import re
import urllib.parse
from flask import Flask, render_template, jsonify, request
import feedparser
import requests
from bs4 import BeautifulSoup

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

def parse_release_notes():
    """Fetches and parses BigQuery release notes XML feed."""
    try:
        # Use requests with a standard User-Agent header for reliable fetching
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        }
        resp = requests.get(FEED_URL, headers=headers, timeout=15)
        resp.raise_for_status()
        
        feed = feedparser.parse(resp.content)
    except Exception as e:
        print(f"Error fetching feed with requests, fallback to feedparser direct: {e}")
        feed = feedparser.parse(FEED_URL)

    feed_meta = {
        'title': feed.feed.get('title', 'BigQuery Release Notes'),
        'link': feed.feed.get('link', 'https://cloud.google.com/bigquery/docs/release-notes'),
        'updated': feed.feed.get('updated', '')
    }

    entries = []
    item_id_counter = 1

    for entry in feed.entries:
        date_str = entry.get('title', 'Unknown Date')
        canonical_link = entry.get('link', 'https://cloud.google.com/bigquery/docs/release-notes')
        entry_id = entry.get('id', f'entry-{item_id_counter}')
        
        # Get full HTML content
        content_html = ""
        if entry.get('content') and len(entry['content']) > 0:
            content_html = entry['content'][0].get('value', '')
        elif entry.get('summary'):
            content_html = entry.get('summary', '')

        soup = BeautifulSoup(content_html, 'html.parser')
        
        # Breakdown into individual update items based on h3/h2 section tags if available,
        # or treat as one combined item if no subheadings.
        sub_sections = []
        headings = soup.find_all(['h2', 'h3', 'h4'])

        if headings:
            for h in headings:
                category = h.get_text(strip=True)
                # Collect siblings until next heading
                sibling_html = []
                curr = h.next_sibling
                while curr and curr.name not in ['h2', 'h3', 'h4']:
                    sibling_html.append(str(curr))
                    curr = curr.next_sibling
                
                section_raw_html = "".join(sibling_html).strip()
                sec_soup = BeautifulSoup(section_raw_html, 'html.parser')
                text_content = sec_soup.get_text(separator=' ', strip=True)

                if text_content:
                    sub_sections.append({
                        'id': f"item-{item_id_counter}",
                        'date': date_str,
                        'category': category,
                        'html_content': section_raw_html,
                        'text_content': text_content,
                        'link': canonical_link,
                        'parent_entry_id': entry_id
                    })
                    item_id_counter += 1
        else:
            # Single section
            text_content = soup.get_text(separator=' ', strip=True)
            sub_sections.append({
                'id': f"item-{item_id_counter}",
                'date': date_str,
                'category': 'General',
                'html_content': content_html,
                'text_content': text_content,
                'link': canonical_link,
                'parent_entry_id': entry_id
            })
            item_id_counter += 1

        entries.append({
            'entry_id': entry_id,
            'date': date_str,
            'link': canonical_link,
            'items': sub_sections
        })

    return feed_meta, entries


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/release-notes')
def get_release_notes():
    try:
        meta, entries = parse_release_notes()
        categories = set()
        total_items = 0
        all_items = []

        for e in entries:
            for item in e['items']:
                categories.add(item['category'])
                total_items += 1
                all_items.append(item)

        return jsonify({
            'success': True,
            'meta': meta,
            'entries': entries,
            'all_items': all_items,
            'categories': sorted(list(categories)),
            'total_items': total_items
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


@app.route('/api/generate-tweet', methods=['POST'])
def generate_tweet():
    data = request.json or {}
    items = data.get('items', [])
    style = data.get('style', 'default') # default, punchy, detailed, emoji
    custom_hashtags = data.get('hashtags', '#BigQuery #GoogleCloud #DataEngineering')

    if not items:
        return jsonify({'success': False, 'error': 'No items selected'}), 400

    # Format selected updates into a tweet string
    if len(items) == 1:
        item = items[0]
        category = item.get('category', 'Update').upper()
        date = item.get('date', '')
        text = item.get('text_content', '')
        link = item.get('link', 'https://cloud.google.com/bigquery/docs/release-notes')

        if style == 'punchy':
            prefix = f"🚀 BigQuery [{category}]: "
        elif style == 'emoji':
            prefix = f"⚡ BigQuery Update ({date}) ✨\n\n🔹 [{category}] "
        else:
            prefix = f"📢 BigQuery Release Note ({date}):\n\n[{category}] "

        avail_len = 280 - len(prefix) - len(custom_hashtags) - 30
        if avail_len < 50:
            avail_len = 100

        if len(text) > avail_len:
            text = text[:avail_len-3] + "..."

        tweet_body = f"{prefix}{text}\n\n{custom_hashtags}\n🔗 {link}"
    else:
        # Multiple items
        date = items[0].get('date', 'Latest')
        header = f"🔥 BigQuery Updates ({date}):\n\n"
        bullets = []
        for it in items:
            cat = it.get('category', 'Update')
            txt = it.get('text_content', '')
            if len(txt) > 60:
                txt = txt[:57] + "..."
            bullets.append(f"• [{cat}] {txt}")
        
        body = "\n".join(bullets)
        link = items[0].get('link', 'https://cloud.google.com/bigquery/docs/release-notes')
        
        full_draft = f"{header}{body}\n\n{custom_hashtags}\n🔗 {link}"
        if len(full_draft) > 275:
            bullets = bullets[:2]
            body = "\n".join(bullets)
            full_draft = f"{header}{body}\n...\n\n{custom_hashtags}\n🔗 {link}"
        
        tweet_body = full_draft

    encoded_tweet = urllib.parse.quote(tweet_body)
    intent_url = f"https://twitter.com/intent/tweet?text={encoded_tweet}"

    return jsonify({
        'success': True,
        'tweet_text': tweet_body,
        'character_count': len(tweet_body),
        'intent_url': intent_url
    })


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)
