import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const testDbPath = path.join(rootDir, 'data', 'test_pulse.sqlite');
const PORT = 3457;
const BASE = `http://127.0.0.1:${PORT}`;

let serverProc;

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server failed to start');
}

test.before(async () => {
  for (const suffix of ['', '-wal', '-shm']) {
    const f = testDbPath + suffix;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
  serverProc = spawn(process.execPath, ['server.js'], {
    cwd: rootDir,
    env: { ...process.env, PORT: String(PORT), PULSE_DB_PATH: testDbPath },
    stdio: 'pipe'
  });
  await waitForHealth();
});

test.after(() => {
  if (serverProc) serverProc.kill();
  for (const suffix of ['', '-wal', '-shm']) {
    const f = testDbPath + suffix;
    if (fs.existsSync(f)) {
      try { fs.unlinkSync(f); } catch {}
    }
  }
});

test('serves all dark-theme pages, seeded stories, users, and posts', async () => {
  for (const page of ['/index.html', '/profile.html', '/auth.html']) {
    const res = await fetch(`${BASE}${page}`);
    assert.equal(res.status, 200);
  }

  const postsRes = await fetch(`${BASE}/api/posts?tab=popular`);
  const postsData = await postsRes.json();
  assert.equal(postsRes.status, 200);
  assert.ok(postsData.posts.length >= 5);

  const storiesRes = await fetch(`${BASE}/api/stories`);
  const storiesData = await storiesRes.json();
  assert.equal(storiesRes.status, 200);
  assert.equal(storiesData.stories.length, 4);
});

test('registration, profile editing, post creation, reactions, and comments', async () => {
  const uniq = Date.now();
  const regRes = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Elena Vance',
      handle: `elena_${uniq}`,
      email: `elena_${uniq}@pulsesocial.io`,
      password: 'Password123',
      bio: 'Creative technologist'
    })
  });
  assert.equal(regRes.status, 201);
  const reg = await regRes.json();
  const auth = { Authorization: `Bearer ${reg.token}`, 'Content-Type': 'application/json' };

  // Update profile
  const patchRes = await fetch(`${BASE}/api/users/me`, {
    method: 'PATCH',
    headers: auth,
    body: JSON.stringify({ name: 'Elena Vance', location: 'Tokyo, JP', bio: 'Dark-UI & Motion Designer' })
  });
  assert.equal(patchRes.status, 200);
  const patched = await patchRes.json();
  assert.equal(patched.user.location, 'Tokyo, JP');

  // Create post
  const createRes = await fetch(`${BASE}/api/posts`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      content: 'Testing dark mode spring animations!',
      topic: 'UI/UX',
      media: ['/images/workspace.jpg']
    })
  });
  assert.equal(createRes.status, 201);
  const { post } = await createRes.json();
  assert.equal(post.topic, 'UI/UX');

  // React with 'fire' then switch to 'wow'
  const likeRes1 = await fetch(`${BASE}/api/posts/${post.id}/like`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({ reaction: 'fire' })
  });
  assert.equal(likeRes1.status, 200);
  const liked1 = await likeRes1.json();
  assert.equal(liked1.post.likes_count, 1);
  assert.equal(liked1.post.viewer_reaction, 'fire');

  const likeRes2 = await fetch(`${BASE}/api/posts/${post.id}/like`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({ reaction: 'wow' })
  });
  const liked2 = await likeRes2.json();
  assert.equal(liked2.post.viewer_reaction, 'wow');

  // Add comment
  const commRes = await fetch(`${BASE}/api/posts/${post.id}/comments`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({ content: 'Loving the obsidian palette!' })
  });
  assert.equal(commRes.status, 201);
  const commented = await commRes.json();
  assert.equal(commented.post.comments_count, 1);
  assert.equal(commented.post.comments[0].content, 'Loving the obsidian palette!');
});

test('follow/unfollow system updates follower counts and following feed', async () => {
  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'bogdan@pulsesocial.io', password: 'Pulse123!' })
  });
  assert.equal(loginRes.status, 200);
  const { token } = await loginRes.json();
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  // Follow Nick Shelburne (user #5)
  const profBefore = await (await fetch(`${BASE}/api/users/nickshelburne`, { headers: auth })).json();
  const initialFollowers = profBefore.profile.followers_count;
  assert.equal(profBefore.profile.is_following, false);

  const followRes = await fetch(`${BASE}/api/users/${profBefore.profile.id}/follow`, {
    method: 'POST',
    headers: auth
  });
  assert.equal(followRes.status, 200);
  const followData = await followRes.json();
  assert.equal(followData.following, true);
  assert.equal(followData.target.followers_count, initialFollowers + 1);

  // Unfollow back
  const unfollowRes = await fetch(`${BASE}/api/users/${profBefore.profile.id}/follow`, {
    method: 'POST',
    headers: auth
  });
  const unfollowData = await unfollowRes.json();
  assert.equal(unfollowData.following, false);
  assert.equal(unfollowData.target.followers_count, initialFollowers);
});
