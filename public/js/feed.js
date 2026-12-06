import {
  api,
  state,
  renderTopbar,
  loadSession,
  buildPostCardHtml,
  attachPostInteractions,
  escapeHtml,
  initials,
  toast
} from './common.js';

let activeView = 'feed'; // 'feed' | 'network' | 'saved'
let activeTab = 'recents'; // 'recents' | 'friends' | 'popular'
let activeTopic = 'All';
let searchQuery = '';
let selectedMedia = '';
let postsCache = [];
let storiesCache = [];
let seenStories = new Set();
let storyTimer = null;

const params = new URLSearchParams(window.location.search);
if (params.get('search')) searchQuery = params.get('search');

renderTopbar({
  activePage: 'feed',
  onSearch: (val) => {
    searchQuery = val.trim();
    if (activeView === 'network') loadNetworkView();
    else loadPosts();
  }
});

if (searchQuery) {
  const inp = document.getElementById('global-search');
  if (inp) inp.value = searchQuery;
}

// ─── Left Rail Profile Card ─────────────────────────────────────────────────
function renderLeftProfile() {
  const card = document.getElementById('left-profile-card');
  const compAvatar = document.getElementById('composer-avatar');
  const myProfLink = document.getElementById('rail-my-profile');
  const authText = document.getElementById('rail-auth-text');

  if (state.user) {
    if (compAvatar) {
      compAvatar.textContent = initials(state.user.name);
      compAvatar.style.background = state.user.avatar_bg;
    }
    if (myProfLink) myProfLink.href = `/profile.html?handle=${encodeURIComponent(state.user.handle)}`;
    if (authText) authText.textContent = 'Account & Switch User';

    card.innerHTML = `
      <div class="avatar-halo-wrap">
        <div class="avatar-halo-ring"></div>
        <div class="avatar-circle" style="background:${escapeHtml(state.user.avatar_bg)}">${escapeHtml(initials(state.user.name))}</div>
        <span class="online-dot"></span>
      </div>
      <a href="/profile.html?handle=${encodeURIComponent(state.user.handle)}" style="font-weight:700;font-size:16px;display:block;">
        ${escapeHtml(state.user.name)}
      </a>
      <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">@${escapeHtml(state.user.handle)}</div>

      <div class="mini-stats">
        <div>
          <div class="mini-stat-val">${state.user.followers_count}</div>
          <div class="mini-stat-lbl">Followers</div>
        </div>
        <div>
          <div class="mini-stat-val">${state.user.following_count}</div>
          <div class="mini-stat-lbl">Following</div>
        </div>
        <div>
          <div class="mini-stat-val">${state.user.posts_count}</div>
          <div class="mini-stat-lbl">Posts</div>
        </div>
      </div>
    `;
  } else {
    if (authText) authText.textContent = 'Sign In / Register';
    card.innerHTML = `
      <div class="avatar-halo-wrap">
        <div class="avatar-halo-ring"></div>
        <div class="avatar-circle" style="background:linear-gradient(135deg,#7C5CFF,#38BDF8)">✦</div>
      </div>
      <div style="font-weight:700;font-size:15.5px;">Guest Explorer</div>
      <div style="font-size:12px;color:var(--text-muted);margin:4px 0 14px;">Sign in to post, react, comment &amp; follow creators.</div>
      <a href="/auth.html" class="pill-btn primary" style="width:100%;justify-content:center;">Sign In / Demo Switch</a>
    `;
  }
}

// ─── Stories & Story Lightbox ───────────────────────────────────────────────
function renderIgStoriesStrip() {
  const strip = document.getElementById('ig-stories-strip');
  if (!strip) return;
  const selfName = state.user ? state.user.name.split(' ')[0] : 'Your Story';
  const selfAvatar = state.user ? initials(state.user.name) : '+';
  const selfBg = state.user ? state.user.avatar_bg : 'linear-gradient(135deg,#7C5CFF,#38BDF8)';

  strip.innerHTML = `
    <button type="button" class="ig-story-node" id="ig-your-story-btn">
      <span class="ig-story-ring seen">
        <span class="ig-story-avatar" style="background:${escapeHtml(selfBg)}">${escapeHtml(selfAvatar)}</span>
        <span class="ig-story-plus">+</span>
      </span>
      <span class="ig-story-name">${escapeHtml(selfName)}</span>
    </button>
    ${storiesCache.map((s, idx) => `
      <button type="button" class="ig-story-node" data-ig-story="${idx}">
        <span class="ig-story-ring ${seenStories.has(s.id) ? 'seen' : ''}">
          <span class="ig-story-avatar">
            <img src="${escapeHtml(s.image_url)}" alt="${escapeHtml(s.title)}" />
          </span>
        </span>
        <span class="ig-story-name">${escapeHtml(s.author_handle)}</span>
      </button>
    `).join('')}
  `;

  document.getElementById('ig-your-story-btn')?.addEventListener('click', () => {
    document.getElementById('composer-text')?.focus();
    toast('Share a new photo or moment in the composer below!');
  });

  strip.querySelectorAll('[data-ig-story]').forEach((btn) => {
    btn.addEventListener('click', () => openStoryViewer(Number(btn.dataset.igStory)));
  });
}

async function loadStories() {
  const { stories } = await api('/api/stories');
  storiesCache = stories;
  renderIgStoriesStrip();
  const grid = document.getElementById('stories-grid');
  grid.innerHTML = stories.slice(0, 4).map((s, idx) => `
    <div class="story-tile" data-story-idx="${idx}">
      <img src="${escapeHtml(s.image_url)}" alt="${escapeHtml(s.title)}" />
      <div class="story-label">
        <span style="width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font-size:9px;background:${escapeHtml(s.avatar_bg || 'var(--accent-violet)')}">${escapeHtml(initials(s.author_name))}</span>
        <span>${escapeHtml(s.title)}</span>
      </div>
    </div>
  `).join('');

  grid.querySelectorAll('[data-story-idx]').forEach((tile) => {
    tile.addEventListener('click', () => openStoryViewer(Number(tile.dataset.storyIdx)));
  });
}

function openStoryViewer(startIdx) {
  const modal = document.getElementById('story-modal');
  const body = document.getElementById('story-modal-body');
  if (!storiesCache.length) return;
  let idx = startIdx;

  function show() {
    clearTimeout(storyTimer);
    const s = storiesCache[idx];
    seenStories.add(s.id);
    renderIgStoriesStrip();
    body.innerHTML = `
      <div style="position:absolute;top:14px;left:14px;right:14px;display:grid;grid-template-columns:repeat(${storiesCache.length},1fr);gap:5px;z-index:4;">
        ${storiesCache.map((_, i) => `
          <div style="height:3px;background:rgba(255,255,255,0.24);border-radius:99px;overflow:hidden;">
            <div class="${i === idx ? 'story-progress-fill' : ''}" style="height:100%;background:#fff;width:${i < idx ? '100%' : '0%'};"></div>
          </div>
        `).join('')}
      </div>
      <div style="position:absolute;top:26px;left:16px;right:16px;z-index:4;display:flex;align-items:center;gap:10px;">
        <div class="post-avatar" style="width:34px;height:34px;font-size:12px;background:${escapeHtml(s.avatar_bg || 'var(--accent-violet)')}">${escapeHtml(initials(s.author_name))}</div>
        <div>
          <div style="font-weight:700;font-size:13.5px;color:#fff;">${escapeHtml(s.author_name)}</div>
          <div style="font-size:11px;color:rgba(255,255,255,0.72)">@${escapeHtml(s.author_handle)}</div>
        </div>
        <button type="button" id="close-story-btn" style="margin-left:auto;width:32px;height:32px;border-radius:50%;border:none;background:rgba(0,0,0,0.5);color:#fff;cursor:pointer;">✕</button>
      </div>
      <img src="${escapeHtml(s.image_url)}" alt="${escapeHtml(s.title)}" style="width:100%;height:100%;object-fit:cover;" />
      <div style="position:absolute;bottom:0;left:0;right:0;padding:28px 18px 20px;background:linear-gradient(180deg,transparent,rgba(0,0,0,0.88));z-index:4;">
        <p style="margin:0 0 12px;font-size:14px;color:#fff;font-weight:600;">${escapeHtml(s.caption)}</p>
        <div style="display:flex;justify-content:space-between;">
          <button type="button" class="pill-btn" id="prev-story-btn" style="height:32px;">← Prev</button>
          <button type="button" class="pill-btn primary" id="next-story-btn" style="height:32px;">Next →</button>
        </div>
      </div>
    `;
    modal.classList.add('open');
    document.getElementById('close-story-btn')?.addEventListener('click', closeStory);
    document.getElementById('prev-story-btn')?.addEventListener('click', () => {
      idx = (idx - 1 + storiesCache.length) % storiesCache.length;
      show();
    });
    document.getElementById('next-story-btn')?.addEventListener('click', () => {
      idx = (idx + 1) % storiesCache.length;
      show();
    });
    storyTimer = setTimeout(() => {
      idx = (idx + 1) % storiesCache.length;
      show();
    }, 5000);
  }

  function closeStory() {
    clearTimeout(storyTimer);
    modal.classList.remove('open');
  }

  modal.onclick = (e) => {
    if (e.target === modal) closeStory();
  };
  show();
}

// ─── Suggestions & Follow Toggle ────────────────────────────────────────────
async function loadSuggestions() {
  const { users } = await api('/api/users');
  document.getElementById('rail-people-count').textContent = String(users.length);
  const list = document.getElementById('suggestions-list');
  const candidates = users
    .filter((u) => !state.user || u.id !== state.user.id)
    .slice(0, 4);

  list.innerHTML = candidates.map((u) => `
    <div class="suggestion-row">
      <a href="/profile.html?handle=${encodeURIComponent(u.handle)}" class="post-avatar" style="width:38px;height:38px;font-size:12px;background:${escapeHtml(u.avatar_bg)}">
        ${escapeHtml(initials(u.name))}
      </a>
      <div style="min-width:0;">
        <a href="/profile.html?handle=${encodeURIComponent(u.handle)}" style="font-size:13px;font-weight:700;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
          ${escapeHtml(u.name)}
        </a>
        <div style="font-size:11px;color:var(--text-muted);">@${escapeHtml(u.handle)}</div>
      </div>
      <button type="button" class="ig-follow-pill ${u.is_following ? 'following' : ''}" data-follow-id="${u.id}" style="margin-left:auto;">
        ${u.is_following ? 'Following ✓' : 'Follow'}
      </button>
    </div>
  `).join('');

  wireFollowButtons(list);
}

function wireFollowButtons(scopeEl) {
  scopeEl.querySelectorAll('[data-follow-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!state.user) {
        toast('Sign in to follow creators', 'error');
        setTimeout(() => { window.location.href = '/auth.html'; }, 800);
        return;
      }
      const id = Number(btn.dataset.followId);
      try {
        const res = await api(`/api/users/${id}/follow`, { method: 'POST' });
        state.user = res.viewer;
        btn.classList.toggle('following', res.following);
        btn.textContent = res.following ? 'Following ✓' : 'Follow';
        renderLeftProfile();
        toast(res.following ? `Following ${res.target.name}` : `Unfollowed ${res.target.name}`);
        if (activeTab === 'friends' && activeView === 'feed') loadPosts();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });
}

// ─── Topic Recommendation Bubbles ───────────────────────────────────────────
const TOPICS = [
  { name: 'UI/UX', icon: '✦', bg: 'linear-gradient(135deg, rgba(124,92,255,0.22), rgba(56,189,248,0.14))' },
  { name: 'Tech', icon: '⌘', bg: 'linear-gradient(135deg, rgba(45,212,191,0.20), rgba(59,130,246,0.14))' },
  { name: 'Coffee & Lifestyle', icon: '☕', bg: 'linear-gradient(135deg, rgba(251,191,36,0.20), rgba(245,158,11,0.10))' },
  { name: 'Hiking', icon: '▲', bg: 'linear-gradient(135deg, rgba(255,94,132,0.22), rgba(139,92,246,0.16))' }
];

function renderTopicBubbles() {
  const wrap = document.getElementById('topic-bubbles');
  wrap.innerHTML = TOPICS.map((t) => `
    <button type="button" class="topic-bubble ${activeTopic === t.name ? 'active' : ''}" data-topic="${escapeHtml(t.name)}" style="background:${t.bg}">
      <div style="font-size:20px;margin-bottom:6px;">${t.icon}</div>
      <div style="font-size:12.5px;font-weight:700;">${escapeHtml(t.name === 'Coffee & Lifestyle' ? 'Coffee' : t.name)}</div>
    </button>
  `).join('');

  wrap.querySelectorAll('.topic-bubble').forEach((el) => {
    el.addEventListener('click', () => {
      activeTopic = activeTopic === el.dataset.topic ? 'All' : el.dataset.topic;
      activeView = 'feed';
      syncNavState();
      renderTopicBubbles();
      loadPosts();
    });
  });
}

// ─── Posts Feed & Network Views ─────────────────────────────────────────────
async function loadPosts() {
  const stream = document.getElementById('feed-stream');
  const chip = document.getElementById('active-filter-chip');
  if (chip) {
    const parts = [];
    if (activeView === 'saved') parts.push('Saved Bookmarks');
    if (activeTopic !== 'All') parts.push(`Topic: #${activeTopic}`);
    if (searchQuery) parts.push(`Search: "${searchQuery}"`);
    chip.textContent = parts.join(' · ');
  }

  const qs = new URLSearchParams({ tab: activeTab });
  if (activeTopic !== 'All') qs.set('topic', activeTopic);
  if (searchQuery) qs.set('search', searchQuery);
  if (activeView === 'saved') qs.set('saved', '1');

  const { posts } = await api(`/api/posts?${qs.toString()}`);
  postsCache = posts;
  renderPostsStream(new Set());
}

function renderPostsStream(openCommentIds) {
  const stream = document.getElementById('feed-stream');
  if (postsCache.length === 0) {
    stream.innerHTML = `
      <div class="surface-card" style="padding:44px 24px;text-align:center;">
        <h3 style="margin:0 0 8px;font-family:'Space Grotesk',sans-serif;">No posts match this view yet</h3>
        <p style="margin:0 0 16px;color:var(--text-secondary);font-size:13.5px;">Try switching tabs, clearing topic filters, or sharing the first post above.</p>
        <button type="button" class="pill-btn primary" id="empty-reset-btn">Reset Feed Filters</button>
      </div>
    `;
    document.getElementById('empty-reset-btn')?.addEventListener('click', () => {
      activeTopic = 'All';
      activeTab = 'recents';
      activeView = 'feed';
      searchQuery = '';
      document.getElementById('global-search').value = '';
      syncNavState();
      renderTopicBubbles();
      loadPosts();
    });
    return;
  }

  stream.innerHTML = postsCache.map((p, idx) => buildPostCardHtml(p, idx, openCommentIds.has(p.id))).join('');
  attachPostInteractions(stream, {
    onPostUpdated: (updatedPost, keepCommentsOpen) => {
      postsCache = postsCache.map((p) => (p.id === updatedPost.id ? updatedPost : p));
      const set = new Set();
      if (keepCommentsOpen) set.add(updatedPost.id);
      renderPostsStream(set);
    },
    onPostDeleted: (deletedId) => {
      postsCache = postsCache.filter((p) => p.id !== deletedId);
      renderPostsStream(new Set());
      loadSession();
    },
    onTopicClick: (topic) => {
      activeTopic = topic;
      renderTopicBubbles();
      loadPosts();
    }
  });
}

async function loadNetworkView() {
  const stream = document.getElementById('feed-stream');
  const qs = searchQuery ? `?search=${encodeURIComponent(searchQuery)}` : '';
  const { users } = await api(`/api/users${qs}`);
  stream.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px;">
      ${users.map((u, idx) => `
        <div class="surface-card reveal delay-${(idx % 4) + 1}" style="padding:18px;display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;align-items:center;gap:12px;">
            <a href="/profile.html?handle=${encodeURIComponent(u.handle)}" class="post-avatar" style="width:48px;height:48px;font-size:16px;background:${escapeHtml(u.avatar_bg)}">
              ${escapeHtml(initials(u.name))}
            </a>
            <div style="min-width:0;">
              <a href="/profile.html?handle=${encodeURIComponent(u.handle)}" style="font-weight:700;font-size:15px;display:block;">${escapeHtml(u.name)}</a>
              <div style="font-size:12px;color:var(--text-muted)">@${escapeHtml(u.handle)}</div>
            </div>
          </div>
          <p style="margin:0;font-size:12.5px;color:var(--text-secondary);line-height:1.45;flex:1;">${escapeHtml(u.bio)}</p>
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;color:var(--text-muted);padding-top:10px;border-top:1px solid var(--border-subtle);">
            <span><strong>${u.followers_count}</strong> followers · <strong>${u.posts_count}</strong> posts</span>
            ${state.user && state.user.id === u.id ? `<span style="color:var(--accent-cyan);font-weight:700;">You</span>` : `
              <button type="button" class="follow-btn ${u.is_following ? 'following' : ''}" data-follow-id="${u.id}">
                ${u.is_following ? 'Following ✓' : 'Follow'}
              </button>
            `}
          </div>
        </div>
      `).join('')}
    </div>
  `;
  wireFollowButtons(stream);
}

// ─── Composer & Navigation Wiring ───────────────────────────────────────────
const mediaTray = document.getElementById('media-picker-tray');
const toggleMediaBtn = document.getElementById('toggle-media-btn');
const customMediaInput = document.getElementById('custom-media-url');

toggleMediaBtn?.addEventListener('click', () => {
  mediaTray.classList.toggle('open');
  toggleMediaBtn.classList.toggle('active', mediaTray.classList.contains('open'));
});

document.querySelectorAll('.preset-thumb').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.preset-thumb').forEach((b) => b.classList.remove('selected'));
    btn.classList.add('selected');
    selectedMedia = btn.dataset.preset;
    customMediaInput.value = selectedMedia;
  });
});

document.getElementById('clear-media-btn')?.addEventListener('click', () => {
  selectedMedia = '';
  customMediaInput.value = '';
  document.querySelectorAll('.preset-thumb').forEach((b) => b.classList.remove('selected'));
});

document.getElementById('post-composer-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.user) {
    toast('Please sign in first to publish a post', 'error');
    setTimeout(() => { window.location.href = '/auth.html'; }, 800);
    return;
  }
  const content = document.getElementById('composer-text').value.trim();
  const mediaVal = customMediaInput.value.trim() || selectedMedia;
  const topic = document.getElementById('composer-topic').value;
  const visibility = document.getElementById('composer-visibility').value;

  const submitBtn = document.getElementById('composer-submit-btn');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Sending...';
  try {
    const { post } = await api('/api/posts', {
      method: 'POST',
      body: JSON.stringify({
        content,
        topic,
        visibility,
        media: mediaVal ? [mediaVal] : []
      })
    });
    e.target.reset();
    selectedMedia = '';
    mediaTray.classList.remove('open');
    toggleMediaBtn.classList.remove('active');
    document.querySelectorAll('.preset-thumb').forEach((b) => b.classList.remove('selected'));
    postsCache = [post, ...postsCache];
    renderPostsStream(new Set());
    await loadSession();
    renderLeftProfile();
    toast('Post published live!');
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Send Post →';
  }
});

function syncNavState() {
  document.querySelectorAll('.rail-link[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === activeView);
  });
  const heading = document.getElementById('center-heading');
  const tabs = document.getElementById('feed-tabs');
  const composer = document.getElementById('composer-section');
  if (activeView === 'network') {
    heading.textContent = 'People & Creators';
    tabs.style.display = 'none';
    composer.style.display = 'none';
  } else {
    heading.textContent = activeView === 'saved' ? 'Saved Bookmarks' : 'Feeds';
    tabs.style.display = 'inline-flex';
    composer.style.display = 'block';
  }
}

document.querySelectorAll('.rail-link[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeView = btn.dataset.view;
    syncNavState();
    if (activeView === 'network') loadNetworkView();
    else loadPosts();
  });
});

document.querySelectorAll('.seg-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.seg-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeTab = btn.dataset.tab;
    loadPosts();
  });
});

document.getElementById('see-all-people-btn')?.addEventListener('click', () => {
  activeView = 'network';
  syncNavState();
  loadNetworkView();
});

document.getElementById('clear-topic-btn')?.addEventListener('click', () => {
  activeTopic = 'All';
  renderTopicBubbles();
  loadPosts();
});

(async function init() {
  await loadSession();
  renderLeftProfile();
  renderTopicBubbles();
  await Promise.all([loadStories(), loadSuggestions(), loadPosts()]);
})();
