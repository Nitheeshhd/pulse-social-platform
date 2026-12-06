import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, initDatabase } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3001);
const JWT_SECRET = process.env.JWT_SECRET || 'pulse-social-midnight-secret-2026';

initDatabase();

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Helpers ────────────────────────────────────────────────────────────────
function signToken(user) {
  return jwt.sign({ id: user.id, handle: user.handle }, JWT_SECRET, { expiresIn: '7d' });
}

function getUserStats(userId) {
  const followers = db.prepare('SELECT COUNT(*) AS c FROM followers WHERE following_id = ?').get(userId).c;
  const following = db.prepare('SELECT COUNT(*) AS c FROM followers WHERE follower_id = ?').get(userId).c;
  const posts = db.prepare('SELECT COUNT(*) AS c FROM posts WHERE user_id = ?').get(userId).c;
  return { followers_count: followers, following_count: following, posts_count: posts };
}

function sanitizeUser(row, viewerId = null) {
  if (!row) return null;
  const stats = getUserStats(row.id);
  const isFollowing = viewerId && viewerId !== row.id
    ? Boolean(db.prepare('SELECT 1 FROM followers WHERE follower_id = ? AND following_id = ?').get(viewerId, row.id))
    : false;
  return {
    id: row.id,
    name: row.name,
    handle: row.handle,
    email: row.email,
    bio: row.bio,
    location: row.location,
    avatar_bg: row.avatar_bg,
    cover_gradient: row.cover_gradient,
    verified: Boolean(row.verified),
    created_at: row.created_at,
    ...stats,
    is_following: isFollowing
  };
}

function getAuthUser(req) {
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : null;
  const token = req.cookies?.pulse_token || bearer;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(decoded.id);
    return row ? sanitizeUser(row, row.id) : null;
  } catch {
    return null;
  }
}

function requireAuth(req, res, next) {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Please sign in to interact.' });
  req.user = user;
  next();
}

function enrichPosts(rows, viewerId = null) {
  const getComments = db.prepare(`
    SELECT c.id, c.post_id, c.user_id, c.content, c.created_at,
           u.name AS author_name, u.handle AS author_handle, u.avatar_bg AS author_avatar, u.verified AS author_verified
    FROM comments c
    JOIN users u ON u.id = c.user_id
    WHERE c.post_id = ?
    ORDER BY c.id ASC
  `);
  const getLikes = db.prepare('SELECT user_id, reaction FROM post_likes WHERE post_id = ?');
  const getBookmark = db.prepare('SELECT 1 FROM post_bookmarks WHERE post_id = ? AND user_id = ?');
  const getFollow = db.prepare('SELECT 1 FROM followers WHERE follower_id = ? AND following_id = ?');

  return rows.map((p) => {
    const likes = getLikes.all(p.id);
    const reactionCounts = {};
    let viewerReaction = null;
    for (const l of likes) {
      reactionCounts[l.reaction] = (reactionCounts[l.reaction] || 0) + 1;
      if (viewerId && l.user_id === viewerId) viewerReaction = l.reaction;
    }
    const comments = getComments.all(p.id).map((c) => ({
      ...c,
      author_verified: Boolean(c.author_verified)
    }));

    return {
      id: p.id,
      user_id: p.user_id,
      content: p.content,
      media: JSON.parse(p.media_json || '[]'),
      topic: p.topic,
      visibility: p.visibility,
      views_count: p.views_count,
      created_at: p.created_at,
      author: {
        id: p.user_id,
        name: p.author_name,
        handle: p.author_handle,
        avatar_bg: p.author_avatar,
        verified: Boolean(p.author_verified)
      },
      likes_count: likes.length,
      reaction_counts: reactionCounts,
      viewer_reaction: viewerReaction,
      viewer_bookmarked: viewerId ? Boolean(getBookmark.get(p.id, viewerId)) : false,
      viewer_following: viewerId && viewerId !== p.user_id ? Boolean(getFollow.get(viewerId, p.user_id)) : false,
      comments_count: comments.length,
      comments
    };
  });
}

// ─── Health ─────────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'pulse-social', timestamp: new Date().toISOString() });
});

// ─── Auth Routes ────────────────────────────────────────────────────────────
app.post('/api/auth/register', (req, res) => {
  const name = String(req.body.name || '').trim();
  const rawHandle = String(req.body.handle || name.toLowerCase().replace(/[^a-z0-9.]+/g, '')).trim().toLowerCase();
  const handle = rawHandle.replace(/^@/, '');
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const bio = String(req.body.bio || 'Exploring dark-mode design & visual stories on PULSE.').trim();
  const location = String(req.body.location || 'Remote').trim();

  if (name.length < 2) return res.status(400).json({ error: 'Name must be at least 2 characters.' });
  if (!/^[a-z0-9._]{2,24}$/.test(handle)) {
    return res.status(400).json({ error: 'Handle must be 2-24 lowercase letters, numbers, dots, or underscores.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ? OR handle = ?').get(email, handle);
  if (existing) {
    return res.status(409).json({ error: 'Email or @handle is already taken.' });
  }

  const palettes = [
    'linear-gradient(135deg, #7C5CFF 0%, #38BDF8 100%)',
    'linear-gradient(135deg, #FF6B8B 0%, #FF9F43 100%)',
    'linear-gradient(135deg, #2DD4BF 0%, #3B82F6 100%)',
    'linear-gradient(135deg, #EC4899 0%, #8B5CF6 100%)'
  ];
  const avatarBg = palettes[Math.floor(Math.random() * palettes.length)];
  const passwordHash = bcrypt.hashSync(password, 10);

  const result = db.prepare(`
    INSERT INTO users (name, handle, email, password_hash, bio, location, avatar_bg)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(name, handle, email, passwordHash, bio, location, avatarBg);

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
  const user = sanitizeUser(row, row.id);
  const token = signToken(user);

  res.cookie('pulse_token', token, { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000 });
  res.status(201).json({ user, token });
});

app.post('/api/auth/login', (req, res) => {
  const identifier = String(req.body.email || req.body.identifier || '').trim().toLowerCase().replace(/^@/, '');
  const password = String(req.body.password || '');

  const row = db.prepare('SELECT * FROM users WHERE email = ? OR handle = ?').get(identifier, identifier);
  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid credentials.' });
  }

  const user = sanitizeUser(row, row.id);
  const token = signToken(user);
  res.cookie('pulse_token', token, { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000 });
  res.json({ user, token });
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('pulse_token');
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  res.json({ user: getAuthUser(req) });
});

// ─── User Profiles & Follow System ──────────────────────────────────────────
app.get('/api/users', (req, res) => {
  const viewer = getAuthUser(req);
  const search = String(req.query.search || '').trim().toLowerCase();
  const filter = req.query.filter; // 'suggestions' | 'following' | 'followers'

  let rows = db.prepare('SELECT * FROM users ORDER BY id ASC').all();
  if (search) {
    rows = rows.filter((u) =>
      u.name.toLowerCase().includes(search) ||
      u.handle.toLowerCase().includes(search) ||
      u.bio.toLowerCase().includes(search)
    );
  }

  let profiles = rows.map((r) => sanitizeUser(r, viewer?.id || null));

  if (viewer && filter === 'suggestions') {
    profiles = profiles.filter((p) => p.id !== viewer.id && !p.is_following);
  } else if (viewer && filter === 'following') {
    profiles = profiles.filter((p) => p.is_following);
  } else if (viewer && filter === 'followers') {
    const followerIds = new Set(
      db.prepare('SELECT follower_id FROM followers WHERE following_id = ?').all(viewer.id).map((r) => r.follower_id)
    );
    profiles = profiles.filter((p) => followerIds.has(p.id));
  }

  res.json({ users: profiles });
});

app.get('/api/users/:handle', (req, res) => {
  const viewer = getAuthUser(req);
  const key = String(req.params.handle || '').toLowerCase().replace(/^@/, '');
  const row = /^\d+$/.test(key)
    ? db.prepare('SELECT * FROM users WHERE id = ?').get(Number(key))
    : db.prepare('SELECT * FROM users WHERE handle = ?').get(key);

  if (!row) return res.status(404).json({ error: 'Profile not found.' });

  const profile = sanitizeUser(row, viewer?.id || null);

  const followers = db.prepare(`
    SELECT u.* FROM followers f JOIN users u ON u.id = f.follower_id WHERE f.following_id = ?
  `).all(row.id).map((u) => sanitizeUser(u, viewer?.id || null));

  const following = db.prepare(`
    SELECT u.* FROM followers f JOIN users u ON u.id = f.following_id WHERE f.follower_id = ?
  `).all(row.id).map((u) => sanitizeUser(u, viewer?.id || null));

  const postRows = db.prepare(`
    SELECT p.*, u.name AS author_name, u.handle AS author_handle, u.avatar_bg AS author_avatar, u.verified AS author_verified
    FROM posts p JOIN users u ON u.id = p.user_id
    WHERE p.user_id = ?
    ORDER BY p.id DESC
  `).all(row.id);

  res.json({
    profile,
    followers,
    following,
    posts: enrichPosts(postRows, viewer?.id || null)
  });
});

app.patch('/api/users/me', requireAuth, (req, res) => {
  const name = String(req.body.name || req.user.name).trim();
  const bio = String(req.body.bio ?? req.user.bio).trim();
  const location = String(req.body.location ?? req.user.location).trim();
  if (name.length < 2) return res.status(400).json({ error: 'Name must be at least 2 characters.' });

  db.prepare('UPDATE users SET name = ?, bio = ?, location = ? WHERE id = ?')
    .run(name, bio, location, req.user.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: sanitizeUser(updated, req.user.id) });
});

app.post('/api/users/:id/follow', requireAuth, (req, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'You cannot follow yourself.' });
  }
  const target = db.prepare('SELECT id FROM users WHERE id = ?').get(targetId);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const existing = db.prepare(
    'SELECT id FROM followers WHERE follower_id = ? AND following_id = ?'
  ).get(req.user.id, targetId);

  let following;
  if (existing) {
    db.prepare('DELETE FROM followers WHERE id = ?').run(existing.id);
    following = false;
  } else {
    db.prepare('INSERT INTO followers (follower_id, following_id) VALUES (?, ?)').run(req.user.id, targetId);
    following = true;
  }

  const targetRow = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
  const viewerRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({
    following,
    target: sanitizeUser(targetRow, req.user.id),
    viewer: sanitizeUser(viewerRow, req.user.id)
  });
});

// ─── Stories ────────────────────────────────────────────────────────────────
app.get('/api/stories', (_req, res) => {
  const stories = db.prepare(`
    SELECT s.*, u.name AS author_name, u.handle AS author_handle, u.avatar_bg AS author_avatar
    FROM stories s
    JOIN users u ON u.id = s.user_id
    ORDER BY s.id ASC
  `).all();
  res.json({ stories });
});

// ─── Posts, Reactions & Comments ────────────────────────────────────────────
app.get('/api/posts', (req, res) => {
  const viewer = getAuthUser(req);
  const { tab = 'recents', topic, search, saved, handle } = req.query;

  const conditions = [];
  const params = [];

  if (topic && topic !== 'All') {
    conditions.push('p.topic = ?');
    params.push(topic);
  }
  if (search) {
    const q = `%${String(search).trim().toLowerCase()}%`;
    conditions.push('(LOWER(p.content) LIKE ? OR LOWER(u.name) LIKE ? OR LOWER(u.handle) LIKE ? OR LOWER(p.topic) LIKE ?)');
    params.push(q, q, q, q);
  }
  if (handle) {
    conditions.push('LOWER(u.handle) = ?');
    params.push(String(handle).toLowerCase().replace(/^@/, ''));
  }
  if (tab === 'friends' && viewer) {
    conditions.push('(p.user_id IN (SELECT following_id FROM followers WHERE follower_id = ?) OR p.user_id = ?)');
    params.push(viewer.id, viewer.id);
  }
  if (saved === '1' && viewer) {
    conditions.push('p.id IN (SELECT post_id FROM post_bookmarks WHERE user_id = ?)');
    params.push(viewer.id);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  let orderBy = 'p.id DESC';
  if (tab === 'popular') {
    orderBy = '(SELECT COUNT(*) FROM post_likes pl WHERE pl.post_id = p.id) DESC, p.views_count DESC, p.id DESC';
  }

  const rows = db.prepare(`
    SELECT p.*, u.name AS author_name, u.handle AS author_handle, u.avatar_bg AS author_avatar, u.verified AS author_verified
    FROM posts p
    JOIN users u ON u.id = p.user_id
    ${whereClause}
    ORDER BY ${orderBy}
  `).all(...params);

  res.json({ posts: enrichPosts(rows, viewer?.id || null) });
});

app.post('/api/posts', requireAuth, (req, res) => {
  const content = String(req.body.content || '').trim();
  const topic = String(req.body.topic || 'UI/UX').trim();
  const visibility = String(req.body.visibility || 'Public').trim();
  const media = Array.isArray(req.body.media)
    ? req.body.media.map((m) => String(m).trim()).filter(Boolean)
    : [];

  if (content.length < 2 && media.length === 0) {
    return res.status(400).json({ error: 'Write a thought or attach an image to post.' });
  }

  const result = db.prepare(`
    INSERT INTO posts (user_id, content, media_json, topic, visibility, views_count)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(req.user.id, content, JSON.stringify(media), topic, visibility, 1);

  const row = db.prepare(`
    SELECT p.*, u.name AS author_name, u.handle AS author_handle, u.avatar_bg AS author_avatar, u.verified AS author_verified
    FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?
  `).get(result.lastInsertRowid);

  res.status(201).json({ post: enrichPosts([row], req.user.id)[0] });
});

app.delete('/api/posts/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const post = db.prepare('SELECT user_id FROM posts WHERE id = ?').get(id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  if (post.user_id !== req.user.id) return res.status(403).json({ error: 'You can only delete your own posts.' });

  db.prepare('DELETE FROM posts WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/posts/:id/like', requireAuth, (req, res) => {
  const postId = Number(req.params.id);
  const validReactions = ['heart', 'fire', 'wow', 'clap', 'love'];
  const requested = String(req.body.reaction || 'heart').toLowerCase();
  const reaction = validReactions.includes(requested) ? requested : 'heart';

  const post = db.prepare('SELECT id FROM posts WHERE id = ?').get(postId);
  if (!post) return res.status(404).json({ error: 'Post not found.' });

  const existing = db.prepare('SELECT id, reaction FROM post_likes WHERE post_id = ? AND user_id = ?').get(postId, req.user.id);

  if (existing && (!req.body.reaction || existing.reaction === reaction)) {
    db.prepare('DELETE FROM post_likes WHERE id = ?').run(existing.id);
  } else if (existing) {
    db.prepare('UPDATE post_likes SET reaction = ? WHERE id = ?').run(reaction, existing.id);
  } else {
    db.prepare('INSERT INTO post_likes (post_id, user_id, reaction) VALUES (?, ?, ?)').run(postId, req.user.id, reaction);
  }

  const row = db.prepare(`
    SELECT p.*, u.name AS author_name, u.handle AS author_handle, u.avatar_bg AS author_avatar, u.verified AS author_verified
    FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?
  `).get(postId);

  res.json({ post: enrichPosts([row], req.user.id)[0] });
});

app.post('/api/posts/:id/bookmark', requireAuth, (req, res) => {
  const postId = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM post_bookmarks WHERE post_id = ? AND user_id = ?').get(postId, req.user.id);
  let bookmarked;
  if (existing) {
    db.prepare('DELETE FROM post_bookmarks WHERE id = ?').run(existing.id);
    bookmarked = false;
  } else {
    db.prepare('INSERT INTO post_bookmarks (post_id, user_id) VALUES (?, ?)').run(postId, req.user.id);
    bookmarked = true;
  }
  res.json({ bookmarked });
});

app.post('/api/posts/:id/comments', requireAuth, (req, res) => {
  const postId = Number(req.params.id);
  const content = String(req.body.content || '').trim();
  if (!content) return res.status(400).json({ error: 'Comment cannot be empty.' });

  const post = db.prepare('SELECT id FROM posts WHERE id = ?').get(postId);
  if (!post) return res.status(404).json({ error: 'Post not found.' });

  db.prepare('INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)').run(postId, req.user.id, content);

  const row = db.prepare(`
    SELECT p.*, u.name AS author_name, u.handle AS author_handle, u.avatar_bg AS author_avatar, u.verified AS author_verified
    FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?
  `).get(postId);

  res.status(201).json({ post: enrichPosts([row], req.user.id)[0] });
});

app.delete('/api/comments/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const comment = db.prepare('SELECT user_id FROM comments WHERE id = ?').get(id);
  if (!comment) return res.status(404).json({ error: 'Comment not found.' });
  if (comment.user_id !== req.user.id) return res.status(403).json({ error: 'Cannot delete another user comment.' });

  db.prepare('DELETE FROM comments WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`PULSE Social server running at http://localhost:${PORT}`);
});
