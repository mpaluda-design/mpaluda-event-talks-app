// Application State
let appData = {
  entries: [],
  allItems: [],
  categories: [],
  selectedItemIds: new Set(),
  currentCategory: 'ALL',
  searchQuery: '',
  currentStyle: 'default'
};

// DOM Elements
const timelineContainer = document.getElementById('timelineContainer');
const categoryPills = document.getElementById('categoryPills');
const searchInput = document.getElementById('searchInput');
const totalCountEl = document.getElementById('totalCount');
const lastUpdatedEl = document.getElementById('lastUpdated');
const refreshSpinner = document.getElementById('refreshSpinner');
const refreshIcon = document.getElementById('refreshIcon');
const selectionBar = document.getElementById('selectionBar');
const selectedCountEl = document.getElementById('selectedCount');

// Modal Elements
const tweetModal = document.getElementById('tweetModal');
const tweetContent = document.getElementById('tweetContent');
const charCountLabel = document.getElementById('charCountLabel');
const charBarFill = document.getElementById('charBarFill');
const hashtagInput = document.getElementById('hashtagInput');

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
  fetchReleaseNotes();
});

// Fetch Release Notes from Backend
async function fetchReleaseNotes() {
  setLoadingState(true);
  try {
    const res = await fetch('/api/release-notes');
    const data = await res.json();

    if (data.success) {
      appData.entries = data.entries;
      appData.allItems = data.all_items;
      appData.categories = data.categories;

      totalCountEl.textContent = data.total_items;
      lastUpdatedEl.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      renderCategoryPills();
      renderTimeline();
      showToast('Release notes updated successfully!');
    } else {
      showToast('Error loading release notes: ' + data.error, true);
    }
  } catch (err) {
    console.error('Fetch error:', err);
    showToast('Network error while fetching release notes.', true);
  } finally {
    setLoadingState(false);
  }
}

function setLoadingState(isLoading) {
  if (isLoading) {
    refreshSpinner.classList.remove('hidden');
    refreshIcon.classList.add('hidden');
  } else {
    refreshSpinner.classList.add('hidden');
    refreshIcon.classList.remove('hidden');
  }
}

// Render Category Filters
function renderCategoryPills() {
  categoryPills.innerHTML = `<button class="pill ${appData.currentCategory === 'ALL' ? 'active' : ''}" onclick="filterCategory('ALL', this)">All</button>`;
  
  appData.categories.forEach(cat => {
    const activeClass = appData.currentCategory === cat ? 'active' : '';
    const btn = document.createElement('button');
    btn.className = `pill ${activeClass}`;
    btn.textContent = cat;
    btn.onclick = (e) => filterCategory(cat, btn);
    categoryPills.appendChild(btn);
  });
}

function filterCategory(cat, element) {
  appData.currentCategory = cat;
  document.querySelectorAll('#categoryPills .pill').forEach(p => p.classList.remove('active'));
  element.classList.add('active');
  renderTimeline();
}

function applyFilters() {
  appData.searchQuery = searchInput.value.toLowerCase().trim();
  renderTimeline();
}

function resetFilters() {
  searchInput.value = '';
  appData.searchQuery = '';
  appData.currentCategory = 'ALL';
  renderCategoryPills();
  renderTimeline();
}

// Render Release Notes Timeline
function renderTimeline() {
  timelineContainer.innerHTML = '';

  let filteredCount = 0;

  appData.entries.forEach(entry => {
    // Filter items in this date entry
    const validItems = entry.items.filter(item => {
      const matchCat = appData.currentCategory === 'ALL' || item.category === appData.currentCategory;
      const matchSearch = !appData.searchQuery || 
        item.text_content.toLowerCase().includes(appData.searchQuery) ||
        item.category.toLowerCase().includes(appData.searchQuery) ||
        entry.date.toLowerCase().includes(appData.searchQuery);
      return matchCat && matchSearch;
    });

    if (validItems.length > 0) {
      filteredCount += validItems.length;

      // Create Group Header for Date
      const groupHeader = document.createElement('div');
      groupHeader.className = 'date-group-header';
      groupHeader.innerHTML = `
        <h2><i class="fa-regular fa-calendar-days" style="color:var(--gcp-blue); margin-right:8px;"></i>${entry.date}</h2>
        <div class="date-group-line"></div>
      `;
      timelineContainer.appendChild(groupHeader);

      // Cards Grid
      const cardsGrid = document.createElement('div');
      cardsGrid.className = 'cards-grid';

      validItems.forEach(item => {
        const isSelected = appData.selectedItemIds.has(item.id);
        const card = document.createElement('div');
        card.className = `note-card ${isSelected ? 'selected' : ''}`;
        card.id = `card-${item.id}`;

        const catClass = getTagClass(item.category);

        card.innerHTML = `
          <div class="card-select">
            <input type="checkbox" class="custom-checkbox" ${isSelected ? 'checked' : ''} onchange="toggleItemSelection('${item.id}', this.checked)">
          </div>
          <div class="card-body">
            <div class="card-header">
              <span class="category-tag ${catClass}">${item.category}</span>
              <span class="card-date">${item.date}</span>
            </div>
            <div class="card-content">
              ${item.html_content}
            </div>
            <div class="card-actions">
              <button class="btn btn-twitter btn-sm" onclick="openSingleTweetModal('${item.id}')">
                <i class="fa-brands fa-x-twitter"></i> Tweet Update
              </button>
              <button class="btn btn-outline btn-sm" onclick="copyItemText('${item.id}')">
                <i class="fa-regular fa-copy"></i> Copy Text
              </button>
              <a href="${item.link}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">
                <i class="fa-solid fa-arrow-up-right-from-square"></i> Docs
              </a>
            </div>
          </div>
        `;

        cardsGrid.appendChild(card);
      });

      timelineContainer.appendChild(cardsGrid);
    }
  });

  if (filteredCount === 0) {
    timelineContainer.innerHTML = `
      <div class="empty-state">
        <i class="fa-solid fa-filter-circle-xmark"></i>
        <p>No release notes found matching your filter criteria.</p>
        <button class="btn btn-outline" style="margin-top:12px;" onclick="resetFilters()">Clear Filters</button>
      </div>
    `;
  }
}

// Category Badge Color Mapping
function getTagClass(cat) {
  const c = cat.toLowerCase();
  if (c.includes('feature')) return 'tag-feature';
  if (c.includes('issue') || c.includes('fix') || c.includes('bug')) return 'tag-issue';
  if (c.includes('announcement')) return 'tag-announcement';
  if (c.includes('deprecated')) return 'tag-deprecated';
  return 'tag-changed';
}

// Selection Handling
function toggleItemSelection(itemId, isChecked) {
  if (isChecked) {
    appData.selectedItemIds.add(itemId);
  } else {
    appData.selectedItemIds.delete(itemId);
  }

  const card = document.getElementById(`card-${itemId}`);
  if (card) {
    if (isChecked) card.classList.add('selected');
    else card.classList.remove('selected');
  }

  updateSelectionBar();
}

function updateSelectionBar() {
  const count = appData.selectedItemIds.size;
  selectedCountEl.textContent = count;

  if (count > 0) {
    selectionBar.style.display = 'flex';
  } else {
    selectionBar.style.display = 'none';
  }
}

function clearSelection() {
  appData.selectedItemIds.clear();
  updateSelectionBar();
  renderTimeline();
}

// Tweet Generation & Modal Logic
function openSingleTweetModal(itemId) {
  const item = appData.allItems.find(i => i.id === itemId);
  if (!item) return;
  generateTweetDraft([item]);
}

function openTweetModalForSelected() {
  const selectedItems = appData.allItems.filter(i => appData.selectedItemIds.has(i.id));
  if (selectedItems.length === 0) {
    showToast('Please select at least one update.', true);
    return;
  }
  generateTweetDraft(selectedItems);
}

async function generateTweetDraft(items) {
  try {
    const res = await fetch('/api/generate-tweet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: items,
        style: appData.currentStyle,
        hashtags: hashtagInput.value
      })
    });

    const data = await res.json();
    if (data.success) {
      tweetContent.value = data.tweet_text;
      updateCharCount();
      tweetModal.classList.add('active');
    } else {
      showToast('Error generating tweet: ' + data.error, true);
    }
  } catch (err) {
    console.error('Tweet draft error:', err);
    showToast('Failed to generate tweet draft.', true);
  }
}

function changeTweetStyle(style, btn) {
  appData.currentStyle = style;
  document.querySelectorAll('.style-selector .pill').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');

  // Re-generate draft with current selection or active single item
  const selectedItems = appData.allItems.filter(i => appData.selectedItemIds.has(i.id));
  if (selectedItems.length > 0) {
    generateTweetDraft(selectedItems);
  }
}

function regenerateDraft() {
  const selectedItems = appData.allItems.filter(i => appData.selectedItemIds.has(i.id));
  if (selectedItems.length > 0) {
    generateTweetDraft(selectedItems);
  }
}

function updateCharCount() {
  const len = tweetContent.value.length;
  charCountLabel.textContent = `${len} / 280 characters`;

  const pct = Math.min((len / 280) * 100, 100);
  charBarFill.style.width = `${pct}%`;

  if (len > 280) {
    charCountLabel.className = 'char-counter danger';
    charBarFill.style.backgroundColor = 'var(--gcp-red)';
  } else if (len > 230) {
    charCountLabel.className = 'char-counter warning';
    charBarFill.style.backgroundColor = 'var(--gcp-yellow)';
  } else {
    charCountLabel.className = 'char-counter';
    charBarFill.style.backgroundColor = 'var(--twitter-blue)';
  }
}

function postToTwitter() {
  const text = tweetContent.value;
  if (!text) return;
  const encodedText = encodeURIComponent(text);
  const intentUrl = `https://twitter.com/intent/tweet?text=${encodedText}`;
  window.open(intentUrl, '_blank', 'width=600,height=500');
}

function copyTweetText() {
  navigator.clipboard.writeText(tweetContent.value).then(() => {
    showToast('Tweet draft copied to clipboard!');
  });
}

function copyItemText(itemId) {
  const item = appData.allItems.find(i => i.id === itemId);
  if (item) {
    navigator.clipboard.writeText(`BigQuery Update (${item.date}):\n${item.text_content}`).then(() => {
      showToast('Update text copied to clipboard!');
    });
  }
}

function closeTweetModal() {
  tweetModal.classList.remove('active');
}

// Toast Notifications
function showToast(msg, isError = false) {
  const toast = document.getElementById('toast');
  const toastMsg = document.getElementById('toastMsg');
  toastMsg.textContent = msg;

  if (isError) {
    toast.style.borderColor = 'var(--gcp-red)';
  } else {
    toast.style.borderColor = 'var(--gcp-green)';
  }

  toast.style.display = 'flex';
  setTimeout(() => {
    toast.style.display = 'none';
  }, 3000);
}
