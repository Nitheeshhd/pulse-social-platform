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

renderTopbar({ activePage: 'profile' });

const params = new URLSearchParams(window.location.search);
let profileData = null;
let openCommentIds = new Set();
let profileTab = 'feed'; // 'feed' | 'grid'

async function loadProfile() {
  await loadSession();
  const handle = params.get('handle') || state.user?.handle || 'nikitinteam';
  const root = document.getElementById('profile-root');
  try {
    profileData = await api(`/api/users/${encodeURIComponent(handle)}`);
    document.title = `${profileData.profile.name} (@${profileData.profile.handle}) — PULSE`;
    renderProfile();
  } catch (err) {
    root.innerHTML = `
      <div class="surface-card" style="padding:48px;text-align:center;">
        <h2 style="font-family:'Space Grotesk',sans-serif;">Profile not found</h2>
        <p style="color:var(--text-secondary);">${escapeHtml(err.message)}</p>
        <a href="/index.html" class="pill-btn primary">Back to Feed</a>
      </div>
    `;
  }
}

function renderProfile() {
  const { profile, followers, following, posts } = profileData;
  const isOwn = state.user && state.user.id === profile.id;
  const root = document.getElementById('profile-root');

  root.innerHTML = `
    <section class="surface-card" style="overflow:hidden;margin-bottom:22px;">
      <div style="height:170px;background:${escapeHtml(profile.cover_gradient)};position:relative;">
        <div style="position:absolute;inset:0;background:radial-gradient(circle at 80% 30%, rgba(124,92,255,0.32), transparent 55%);"></div>
      </div>

      <div style="padding:0 26px 24px;position:relative;">
        <div style="display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:14px;margin-top:-44px;margin-bottom:16px;">
          <div class="avatar-halo-wrap" style="margin:0;width:96px;height:96px;">
            <div class="avatar-halo-ring"></div>
            <div class="avatar-circle" style="width:88px;height:88px;font-size:28px;background:${escapeHtml(profile.avatar_bg)}">
              ${escapeHtml(initials(profile.name))}
            </div>
            <span class="online-dot" style="width:16px;height:16px;bottom:6px;right:6px;"></span>
          </div>

          <div style="display:flex;gap:10px;align-items:center;">
            ${isOwn ? `
              <button type="button" class="pill-btn" id="open-edit-profile-btn">✎ Edit Profile</button>
              <a href="/auth.html" class="pill-btn">Switch Account</a>
            ` : `
              <button type="button" class="follow-btn ${profile.is_following ? 'following' : ''}" style="height:38px;padding:0 22px;font-size:13.5px;" id="profile-follow-btn">
                ${profile.is_following ? 'Following ✓' : '+ Follow'}
              </button>
            `}
          </div>
        </div>

        <div style="display:flex;align-items:center;gap:8px;">
          <h1 style="margin:0;font-family:'Space Grotesk',sans-serif;font-size:28px;">${escapeHtml(profile.name)}</h1>
          ${profile.verified ? `<span class="verified-badge">✓</span>` : ''}
        </div>
        <div style="font-size:13px;color:var(--text-muted);margin:3px 0 12px;">
          @${escapeHtml(profile.handle)} · 📍 ${escapeHtml(profile.location || 'Worldwide')}
        </div>
        <p style="margin:0 0 18px;font-size:14.5px;line-height:1.55;color:#dce1ef;max-width:650px;">
          ${escapeHtml(profile.bio)}
        </p>

        <div style="display:flex;flex-wrap:wrap;gap:18px;padding-top:14px;border-top:1px solid var(--border-subtle);">
          <button type="button" id="show-followers-btn" style="background:none;border:none;color:var(--text-primary);cursor:pointer;font-size:14px;padding:0;">
            <strong>${profile.followers_count}</strong> <span style="color:var(--text-muted)">Followers</span>
          </button>
          <button type="button" id="show-following-btn" style="background:none;border:none;color:var(--text-primary);cursor:pointer;font-size:14px;padding:0;">
            <strong>${profile.following_count}</strong> <span style="color:var(--text-muted)">Following</span>
          </button>
          <span style="font-size:14px;">
            <strong>${profile.posts_count}</strong> <span style="color:var(--text-muted)">Posts</span>
          </span>
        </div>
      </div>
    </section>

    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;gap:12px;flex-wrap:wrap;">
      <div class="segmented-tabs">
        <button type="button" class="seg-tab ${profileTab === 'feed' ? 'active' : ''}" data-ptab="feed">☰ Feed</button>
        <button type="button" class="seg-tab ${profileTab === 'grid' ? 'active' : ''}" data-ptab="grid">⊞ Photo Grid</button>
      </div>
      <a href="/index.html" class="pill-btn" style="height:34px;">← Back to Feed</a>
    </div>

    ${profileTab === 'grid' ? `
      <div class="ig-profile-grid">
        ${posts.filter((p) => p.media?.length).length ? posts.filter((p) => p.media?.length).map((p) => `
          <div class="ig-grid-tile" data-grid-open="${p.id}">
            <img src="${escapeHtml(p.media[0])}" alt="${escapeHtml(p.topic)}" />
            <div class="ig-grid-overlay">
              <span>♥ ${p.likes_count}</span>
              <span>💬 ${p.comments_count}</span>
            </div>
          </div>
        `).join('') : `
          <div class="surface-card" style="grid-column:1/-1;padding:40px;text-align:center;color:var(--text-secondary);">No photo posts yet.</div>
        `}
      </div>
    ` : `
      <div id="profile-posts-list" style="display:flex;flex-direction:column;gap:16px;">
        ${posts.length ? posts.map((p, idx) => buildPostCardHtml(p, idx, openCommentIds.has(p.id))).join('') : `
          <div class="surface-card" style="padding:40px;text-align:center;color:var(--text-secondary);">No posts shared yet.</div>
        `}
      </div>
    `}
  `;

  root.querySelectorAll('[data-ptab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      profileTab = btn.dataset.ptab;
      renderProfile();
    });
  });

  root.querySelectorAll('[data-grid-open]').forEach((tile) => {
    tile.addEventListener('click', () => {
      profileTab = 'feed';
      openCommentIds.add(Number(tile.dataset.gridOpen));
      renderProfile();
    });
  });

  attachPostInteractions(document.getElementById('profile-posts-list'), {
    onPostUpdated: (updated, keepOpen) => {
      profileData.posts = profileData.posts.map((p) => (p.id === updated.id ? updated : p));
      if (keepOpen) openCommentIds.add(updated.id);
      else openCommentIds.delete(updated.id);
      renderProfile();
    },
    onPostDeleted: (deletedId) => {
      profileData.posts = profileData.posts.filter((p) => p.id !== deletedId);
      profileData.profile.posts_count = Math.max(0, profileData.profile.posts_count - 1);
      renderProfile();
    }
  });

  document.getElementById('profile-follow-btn')?.addEventListener('click', async () => {
    if (!state.user) {
      toast('Sign in to follow creators', 'error');
      setTimeout(() => { window.location.href = '/auth.html'; }, 800);
      return;
    }
    const res = await api(`/api/users/${profile.id}/follow`, { method: 'POST' });
    toast(res.following ? `Following ${profile.name}` : `Unfollowed ${profile.name}`);
    await loadProfile();
  });

  document.getElementById('show-followers-btn')?.addEventListener('click', () => openConnectionsModal('Followers', followers));
  document.getElementById('show-following-btn')?.addEventListener('click', () => openConnectionsModal('Following', following));
  document.getElementById('open-edit-profile-btn')?.addEventListener('click', () => {
    document.getElementById('ep-name').value = profile.name;
    document.getElementById('ep-location').value = profile.location || '';
    document.getElementById('ep-bio').value = profile.bio || '';
    document.getElementById('edit-profile-modal').classList.add('open');
  });
}

function openConnectionsModal(title, list) {
  document.getElementById('conn-modal-title').textContent = `${title} (${list.length})`;
  const container = document.getElementById('conn-modal-list');
  container.innerHTML = list.length ? list.map((u) => `
    <div style="display:flex;align-items:center;gap:12px;">
      <a href="/profile.html?handle=${encodeURIComponent(u.handle)}" class="post-avatar" style="width:40px;height:40px;font-size:13px;background:${escapeHtml(u.avatar_bg)}">
        ${escapeHtml(initials(u.name))}
      </a>
      <div style="flex:1;min-width:0;">
        <a href="/profile.html?handle=${encodeURIComponent(u.handle)}" style="font-weight:700;font-size:14px;display:block;">${escapeHtml(u.name)}</a>
        <div style="font-size:12px;color:var(--text-muted)">@${escapeHtml(u.handle)}</div>
      </div>
      <a href="/profile.html?handle=${encodeURIComponent(u.handle)}" class="pill-btn" style="height:30px;">View</a>
    </div>
  `).join('') : `<div style="color:var(--text-secondary);font-size:13.5px;">Nobody here yet.</div>`;

  document.getElementById('connections-modal').classList.add('open');
}

document.getElementById('conn-close-btn')?.addEventListener('click', () => {
  document.getElementById('connections-modal').classList.remove('open');
});
document.getElementById('edit-prof-close')?.addEventListener('click', () => {
  document.getElementById('edit-profile-modal').classList.remove('open');
});

document.getElementById('edit-profile-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/users/me', {
      method: 'PATCH',
      body: JSON.stringify({
        name: document.getElementById('ep-name').value.trim(),
        location: document.getElementById('ep-location').value.trim(),
        bio: document.getElementById('ep-bio').value.trim()
      })
    });
    document.getElementById('edit-profile-modal').classList.remove('open');
    toast('Profile updated');
    await loadProfile();
  } catch (err) {
    toast(err.message, 'error');
  }
});

loadProfile();
