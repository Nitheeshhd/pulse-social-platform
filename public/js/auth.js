import {
  api,
  state,
  renderTopbar,
  loadSession,
  escapeHtml,
  initials,
  toast
} from './common.js';

renderTopbar({ activePage: 'auth' });

let mode = 'login';

const DEMO_USERS = [
  { name: 'Bogdan Nikitin', handle: 'nikitinteam', email: 'bogdan@pulsesocial.io', bg: 'linear-gradient(135deg, #7C5CFF, #38BDF8)' },
  { name: 'George Lobko', handle: 'georgelobko', email: 'george@pulsesocial.io', bg: 'linear-gradient(135deg, #FF6B8B, #FF9F43)' },
  { name: 'Silena Park', handle: 'silena.art', email: 'silena@pulsesocial.io', bg: 'linear-gradient(135deg, #EC4899, #8B5CF6)' },
  { name: 'Vitaliy Boyko', handle: 'vitaliy.studio', email: 'vitaliy@pulsesocial.io', bg: 'linear-gradient(135deg, #2DD4BF, #3B82F6)' }
];

function render() {
  const root = document.getElementById('auth-root');
  root.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1.05fr;gap:24px;align-items:stretch;" class="auth-grid">
      <!-- Left: Quick Persona Switcher & Current Session -->
      <section class="surface-card" style="padding:26px;display:flex;flex-direction:column;justify-content:space-between;background:linear-gradient(155deg,#171b2b 0%,#10131c 100%);">
        <div>
          <span class="topic-badge" style="display:inline-block;margin-bottom:12px;">Dark Social Suite</span>
          <h2 style="margin:0 0 8px;font-family:'Space Grotesk',sans-serif;font-size:28px;">One-Click Creator Switcher</h2>
          <p style="margin:0 0 18px;font-size:13.5px;color:var(--text-secondary);line-height:1.55;">
            Test likes, emoji reactions, nested comments, and bi-directional follow graphs immediately by signing into any creator persona (password: <code>Pulse123!</code>).
          </p>

          <div style="display:flex;flex-direction:column;gap:10px;">
            ${DEMO_USERS.map((u) => `
              <button type="button" class="surface-card" data-demo-login="${escapeHtml(u.email)}" style="padding:12px 14px;display:flex;align-items:center;gap:12px;cursor:pointer;background:rgba(255,255,255,0.03);text-align:left;color:var(--text-primary);transition:all 0.2s;">
                <span class="post-avatar" style="width:38px;height:38px;font-size:12px;background:${u.bg}">${escapeHtml(initials(u.name))}</span>
                <div style="flex:1;">
                  <div style="font-weight:700;font-size:13.5px;">${escapeHtml(u.name)}</div>
                  <div style="font-size:11.5px;color:var(--text-muted)">@${escapeHtml(u.handle)}</div>
                </div>
                <span class="pill-btn" style="height:28px;font-size:11.5px;">Sign In →</span>
              </button>
            `).join('')}
          </div>
        </div>

        ${state.user ? `
          <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;">
            <span style="font-size:13px;color:var(--accent-mint);">● Signed in as <strong>@${escapeHtml(state.user.handle)}</strong></span>
            <button type="button" class="pill-btn" id="logout-btn" style="height:32px;color:var(--accent-rose);">Sign Out</button>
          </div>
        ` : ''}
      </section>

      <!-- Right: Sign In / Create Account Form -->
      <section class="surface-card" style="padding:28px;">
        <div class="segmented-tabs" style="margin-bottom:20px;">
          <button type="button" class="seg-tab ${mode === 'login' ? 'active' : ''}" id="tab-login">Sign In</button>
          <button type="button" class="seg-tab ${mode === 'register' ? 'active' : ''}" id="tab-register">Create Account</button>
        </div>

        <h1 style="margin:0 0 6px;font-family:'Space Grotesk',sans-serif;font-size:26px;">
          ${mode === 'login' ? 'Welcome back to PULSE' : 'Create your profile'}
        </h1>
        <p style="margin:0 0 20px;font-size:13.5px;color:var(--text-secondary);">
          ${mode === 'login' ? 'Sign in with your email or @handle.' : 'Join the community and customize your dark-mode profile.'}
        </p>

        <form id="auth-form" style="display:flex;flex-direction:column;gap:14px;">
          ${mode === 'register' ? `
            <div class="field">
              <label for="a-name">Full Name</label>
              <input id="a-name" required placeholder="Alex Rivera" />
            </div>
            <div class="field">
              <label for="a-handle">Handle</label>
              <input id="a-handle" required placeholder="alex.rivera" />
            </div>
            <div class="field">
              <label for="a-bio">Short Bio</label>
              <input id="a-bio" placeholder="Photographer & motion designer" />
            </div>
          ` : ''}
          <div class="field">
            <label for="a-email">${mode === 'login' ? 'Email or @handle' : 'Email Address'}</label>
            <input id="a-email" required placeholder="bogdan@pulsesocial.io" />
          </div>
          <div class="field">
            <label for="a-pass">Password</label>
            <input id="a-pass" type="password" required minlength="6" placeholder="••••••••" />
          </div>

          <button type="submit" class="pill-btn primary" style="height:44px;justify-content:center;font-size:14px;margin-top:4px;">
            ${mode === 'login' ? 'Sign In →' : 'Create Profile →'}
          </button>
        </form>
      </section>
    </div>
  `;

  document.getElementById('tab-login')?.addEventListener('click', () => { mode = 'login'; render(); });
  document.getElementById('tab-register')?.addEventListener('click', () => { mode = 'register'; render(); });

  root.querySelectorAll('[data-demo-login]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: btn.dataset.demoLogin, password: 'Pulse123!' })
      });
      await loadSession();
      toast(`Signed in as ${state.user.name}`);
      window.location.href = '/index.html';
    });
  });

  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' });
    await loadSession();
    toast('Signed out');
    render();
  });

  document.getElementById('auth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const email = document.getElementById('a-email').value.trim();
      const password = document.getElementById('a-pass').value;
      if (mode === 'register') {
        await api('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: document.getElementById('a-name').value.trim(),
            handle: document.getElementById('a-handle').value.trim(),
            bio: document.getElementById('a-bio').value.trim(),
            email,
            password
          })
        });
        toast('Profile created!');
      } else {
        await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password })
        });
        toast('Signed in!');
      }
      await loadSession();
      window.location.href = '/index.html';
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

(async function init() {
  await loadSession();
  render();
})();
