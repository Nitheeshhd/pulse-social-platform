export const state = {
  user: null,
  onUserChange: []
};

export const REACTION_META = {
  heart: { emoji: '❤️', label: 'Like' },
  fire: { emoji: '🔥', label: 'Fire' },
  wow: { emoji: '😮', label: 'Woow!!!' },
  clap: { emoji: '👏', label: 'Clap' },
  love: { emoji: '😍', label: 'Adore' }
};

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function initials(name) {
  return String(name || '?').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

export function timeAgo(dateStr) {
  const ts = new Date(String(dateStr).replace(' ', 'T') + 'Z').getTime();
  if (Number.isNaN(ts)) return dateStr;
  const diffSec = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function toast(msg, type = 'success') {
  let stack = document.getElementById('toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'toast-stack';
    stack.className = 'toast-stack';
    document.body.appendChild(stack);
  }
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'error' : ''}`;
  el.innerHTML = `<span class="toast-dot"></span><span>${escapeHtml(msg)}</span>`;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = 'all 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 2900);
}

export async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export async function loadSession() {
  try {
    const { user } = await api('/api/auth/me');
    state.user = user;
  } catch {
    state.user = null;
  }
  updateTopbarUser();
  state.onUserChange.forEach((cb) => cb(state.user));
  return state.user;
}

export function renderTopbar({ onSearch = null, activePage = 'feed' } = {}) {
  const host = document.getElementById('topbar-host');
  if (!host) return;

  host.innerHTML = `
    <header class="topbar">
      <button type="button" class="mobile-toggle" id="mobile-rail-btn" aria-label="Menu">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
      </button>

      <a href="/index.html" class="brand-lockup">
        <div class="brand-orb" style="background:var(--ig-gradient);">P</div>
        <span class="brand-name">PULSE</span>
      </a>

      <div class="search-wrap">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input type="search" id="global-search" placeholder="Search posts, creators, #topics..." />
      </div>

      <div class="topbar-right">
        <a href="/index.html" class="pill-btn ${activePage === 'feed' ? 'primary' : ''}">Feed</a>
        <a href="/profile.html" id="top-profile-link" class="pill-btn ${activePage === 'profile' ? 'primary' : ''}">Profile</a>
        <a href="/auth.html" id="top-auth-btn" class="pill-btn">
          <span id="top-user-dot" style="width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:10px;font-weight:800;background:var(--accent-violet);color:#fff;">?</span>
          <span id="top-user-label">Sign In</span>
        </a>
      </div>
    </header>
  `;

  document.getElementById('mobile-rail-btn')?.addEventListener('click', () => {
    document.getElementById('left-rail')?.classList.toggle('open');
  });

  const searchEl = document.getElementById('global-search');
  if (searchEl) {
    if (onSearch) {
      searchEl.addEventListener('input', (e) => onSearch(e.target.value));
    } else {
      searchEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && searchEl.value.trim()) {
          window.location.href = `/index.html?search=${encodeURIComponent(searchEl.value.trim())}`;
        }
      });
    }
  }
}

export function updateTopbarUser() {
  const label = document.getElementById('top-user-label');
  const dot = document.getElementById('top-user-dot');
  const profileLink = document.getElementById('top-profile-link');
  if (!label || !dot) return;

  if (state.user) {
    label.textContent = state.user.name.split(' ')[0];
    dot.textContent = initials(state.user.name);
    dot.style.background = state.user.avatar_bg;
    if (profileLink) profileLink.href = `/profile.html?handle=${encodeURIComponent(state.user.handle)}`;
  } else {
    label.textContent = 'Sign In';
    dot.textContent = '✦';
    dot.style.background = 'var(--accent-violet)';
    if (profileLink) profileLink.href = '/auth.html';
  }
}

export function buildPostCardHtml(post, index = 0, openComments = false) {
  const delayClass = `delay-${(index % 4) + 1}`;
  const isOwner = state.user && state.user.id === post.user_id;
  const activeReact = post.viewer_reaction ? REACTION_META[post.viewer_reaction] : null;
  const isLiked = Boolean(post.viewer_reaction);
  const mediaList = post.media || [];

  const reactionBadges = Object.entries(post.reaction_counts || {})
    .map(([k, cnt]) => `${REACTION_META[k]?.emoji || '❤️'} ${cnt}`)
    .join(' · ');

  return `
    <article class="surface-card post-card reveal ${delayClass}" data-post-id="${post.id}">
      <div class="post-header">
        <a href="/profile.html?handle=${encodeURIComponent(post.author.handle)}" class="ig-story-ring" style="width:46px;height:46px;padding:2px;">
          <span class="ig-story-avatar" style="width:42px;height:42px;font-size:13px;border-width:2px;background:${escapeHtml(post.author.avatar_bg)}">
            ${escapeHtml(initials(post.author.name))}
          </span>
        </a>
        <div>
          <div class="post-author-row">
            <a href="/profile.html?handle=${encodeURIComponent(post.author.handle)}" style="font-weight:700;font-size:14.5px;">
              ${escapeHtml(post.author.name)}
            </a>
            ${post.author.verified ? `<span class="verified-badge" title="Verified creator">✓</span>` : ''}
            <span style="font-size:12px;color:var(--text-muted)">@${escapeHtml(post.author.handle)}</span>
          </div>
          <div class="post-meta-sub">${escapeHtml(timeAgo(post.created_at))} · ${escapeHtml(post.visibility)}</div>
        </div>
        <button type="button" class="topic-badge" data-topic-filter="${escapeHtml(post.topic)}">${escapeHtml(post.topic)}</button>
      </div>

      ${mediaList.length ? `
        <div class="ig-carousel" data-carousel-post="${post.id}" data-slide="0" data-count="${mediaList.length}" title="Double-click to like">
          <div class="ig-carousel-track">
            ${mediaList.map((src) => `
              <div class="ig-carousel-slide">
                <img src="${escapeHtml(src)}" alt="Post media" loading="lazy" />
              </div>
            `).join('')}
          </div>
          <svg class="ig-big-heart" width="88" height="88" viewBox="0 0 24 24" fill="url(#igHeartGrad-${post.id})">
            <defs>
              <linearGradient id="igHeartGrad-${post.id}" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0%" stop-color="#FF3040" />
                <stop offset="50%" stop-color="#E1306C" />
                <stop offset="100%" stop-color="#F77737" />
              </linearGradient>
            </defs>
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
          </svg>
          ${mediaList.length > 1 ? `
            <button type="button" class="ig-carousel-nav prev" data-slide-dir="-1" aria-label="Previous photo">‹</button>
            <button type="button" class="ig-carousel-nav next" data-slide-dir="1" aria-label="Next photo">›</button>
            <div class="ig-carousel-dots">
              ${mediaList.map((_, i) => `<span class="ig-dot ${i === 0 ? 'active' : ''}"></span>`).join('')}
            </div>
          ` : ''}
        </div>
      ` : ''}

      <!-- Instagram-Style Action Row -->
      <div class="ig-action-row">
        <div class="reaction-wrap">
          <div class="reaction-dock">
            ${Object.entries(REACTION_META).map(([key, meta]) => `
              <button type="button" class="dock-emoji-btn" data-react-post="${post.id}" data-reaction="${key}" title="${meta.label}">
                ${meta.emoji}
              </button>
            `).join('')}
          </div>
          <button type="button" class="ig-icon-btn ${isLiked ? 'liked' : ''}" data-react-post="${post.id}" data-reaction="${post.viewer_reaction || 'heart'}" aria-label="Like">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="${isLiked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
            </svg>
          </button>
        </div>

        <button type="button" class="ig-icon-btn" data-toggle-comments="${post.id}" aria-label="Comment">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
          </svg>
        </button>

        <button type="button" class="ig-icon-btn ig-share-btn" data-share-post="${post.id}" aria-label="Share">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="22" y1="2" x2="11" y2="13"/>
            <polygon points="22 2 15 22 11 13 2 9 22 2"/>
          </svg>
        </button>

        ${isOwner ? `
          <button type="button" class="ig-icon-btn" data-delete-post="${post.id}" title="Delete post" style="color:var(--accent-rose);">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
            </svg>
          </button>
        ` : ''}

        <button type="button" class="ig-icon-btn ${post.viewer_bookmarked ? 'bookmarked' : ''}" data-bookmark-post="${post.id}" style="margin-left:auto;" aria-label="Save">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="${post.viewer_bookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
            <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
          </svg>
        </button>
      </div>

      <!-- IG Likes & Caption Block -->
      <div style="display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;margin:6px 0 8px;">
        <span>${post.likes_count} ${post.likes_count === 1 ? 'like' : 'likes'} ${activeReact ? `· ${activeReact.emoji} ${activeReact.label}` : ''}</span>
        <span style="font-size:12px;font-weight:500;color:var(--text-muted);">${reactionBadges || `👁 ${Number(post.views_count || 1).toLocaleString()}`}</span>
      </div>

      <p class="post-body-text" style="margin-bottom:8px;">
        <a href="/profile.html?handle=${encodeURIComponent(post.author.handle)}" style="font-weight:700;margin-right:6px;">${escapeHtml(post.author.handle)}</a>${escapeHtml(post.content)}
      </p>

      <button type="button" data-toggle-comments="${post.id}" style="background:none;border:none;padding:0;color:var(--text-muted);font-size:12.5px;font-weight:600;cursor:pointer;">
        ${post.comments_count > 0 ? `View all ${post.comments_count} comment${post.comments_count === 1 ? '' : 's'}` : 'Add a comment...'}
      </button>

      <div class="comments-drawer ${openComments ? 'open' : ''}" id="comments-drawer-${post.id}">
        <div class="comments-inner">
          <div class="comments-list">
            ${(post.comments || []).map((c) => `
              <div class="comment-item">
                <a href="/profile.html?handle=${encodeURIComponent(c.author_handle)}" class="post-avatar" style="width:30px;height:30px;font-size:11px;background:${escapeHtml(c.author_avatar)}">
                  ${escapeHtml(initials(c.author_name))}
                </a>
                <div style="flex:1;min-width:0;">
                  <div style="display:flex;align-items:center;gap:6px;font-size:12.5px;">
                    <a href="/profile.html?handle=${encodeURIComponent(c.author_handle)}" style="font-weight:700;">${escapeHtml(c.author_name)}</a>
                    <span style="color:var(--text-muted);font-size:11px;">@${escapeHtml(c.author_handle)} · ${escapeHtml(timeAgo(c.created_at))}</span>
                  </div>
                  <div style="font-size:13px;color:#dce1ef;margin-top:3px;">${escapeHtml(c.content)}</div>
                </div>
              </div>
            `).join('')}
          </div>

          <form class="comment-form" data-comment-form="${post.id}">
            <input type="text" placeholder="${state.user ? 'Add a comment...' : 'Sign in to comment...'}" required />
            <button type="submit" class="pill-btn primary" style="height:38px;">Post</button>
          </form>
        </div>
      </div>
    </article>
  `;
}

export function attachPostInteractions(container, { onPostUpdated, onPostDeleted, onTopicClick } = {}) {
  if (!container) return;

  async function sendReaction(postId, reaction = 'heart') {
    if (!state.user) {
      toast('Sign in to react to posts', 'error');
      setTimeout(() => { window.location.href = '/auth.html'; }, 800);
      return;
    }
    try {
      const { post } = await api(`/api/posts/${postId}/like`, {
        method: 'POST',
        body: JSON.stringify({ reaction })
      });
      const card = container.querySelector(`[data-post-id="${postId}"]`);
      const isOpen = card?.querySelector('.comments-drawer')?.classList.contains('open');
      if (onPostUpdated) onPostUpdated(post, isOpen);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  container.querySelectorAll('[data-react-post]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      sendReaction(Number(btn.dataset.reactPost), btn.dataset.reaction || 'heart');
    });
  });

  // Instagram Double-Tap / Double-Click Heart Burst on Carousel
  container.querySelectorAll('.ig-carousel').forEach((carousel) => {
    const postId = Number(carousel.dataset.carouselPost);
    const count = Number(carousel.dataset.count || 1);
    const track = carousel.querySelector('.ig-carousel-track');
    const dots = carousel.querySelectorAll('.ig-dot');

    carousel.querySelectorAll('.ig-carousel-nav').forEach((navBtn) => {
      navBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const dir = Number(navBtn.dataset.slideDir);
        const cur = Number(carousel.dataset.slide || 0);
        const next = (cur + dir + count) % count;
        carousel.dataset.slide = String(next);
        if (track) track.style.transform = `translateX(-${next * 100}%)`;
        dots.forEach((d, idx) => d.classList.toggle('active', idx === next));
      });
    });

    carousel.addEventListener('dblclick', () => {
      const heart = carousel.querySelector('.ig-big-heart');
      if (heart) {
        heart.classList.remove('burst');
        void heart.offsetWidth;
        heart.classList.add('burst');
      }
      const likeBtn = container.querySelector(`.ig-icon-btn[data-react-post="${postId}"]`);
      if (!likeBtn?.classList.contains('liked')) {
        setTimeout(() => sendReaction(postId, 'heart'), 220);
      }
    });
  });

  container.querySelectorAll('[data-toggle-comments]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const drawer = document.getElementById(`comments-drawer-${btn.dataset.toggleComments}`);
      drawer?.classList.toggle('open');
    });
  });

  container.querySelectorAll('[data-share-post]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const url = `${window.location.origin}/index.html#post-${btn.dataset.sharePost}`;
      try { await navigator.clipboard.writeText(url); } catch {}
      toast('Post link copied to share!');
    });
  });

  container.querySelectorAll('[data-bookmark-post]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!state.user) {
        toast('Sign in to save posts', 'error');
        return;
      }
      const postId = Number(btn.dataset.bookmarkPost);
      const { bookmarked } = await api(`/api/posts/${postId}/bookmark`, { method: 'POST' });
      btn.classList.toggle('bookmarked', bookmarked);
      const svg = btn.querySelector('svg');
      if (svg) svg.setAttribute('fill', bookmarked ? 'currentColor' : 'none');
      toast(bookmarked ? 'Saved to your bookmarks' : 'Removed from bookmarks');
    });
  });

  container.querySelectorAll('[data-delete-post]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const postId = Number(btn.dataset.deletePost);
      await api(`/api/posts/${postId}`, { method: 'DELETE' });
      toast('Post deleted');
      if (onPostDeleted) onPostDeleted(postId);
    });
  });

  container.querySelectorAll('[data-comment-form]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.user) {
        toast('Sign in first to comment', 'error');
        setTimeout(() => { window.location.href = '/auth.html'; }, 800);
        return;
      }
      const postId = Number(form.dataset.commentForm);
      const input = form.querySelector('input');
      const content = input.value.trim();
      if (!content) return;
      try {
        const { post } = await api(`/api/posts/${postId}/comments`, {
          method: 'POST',
          body: JSON.stringify({ content })
        });
        toast('Comment posted');
        if (onPostUpdated) onPostUpdated(post, true);
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });

  if (onTopicClick) {
    container.querySelectorAll('[data-topic-filter]').forEach((btn) => {
      btn.addEventListener('click', () => onTopicClick(btn.dataset.topicFilter));
    });
  }
}
