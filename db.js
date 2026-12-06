import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = process.env.PULSE_DB_PATH || path.join(dataDir, 'pulse_social.sqlite');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      handle TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      avatar_bg TEXT NOT NULL DEFAULT 'linear-gradient(135deg, #7C5CFF, #FF5E84)',
      cover_gradient TEXT NOT NULL DEFAULT 'linear-gradient(135deg, #1E1B3A 0%, #2D1F3D 50%, #142433 100%)',
      verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      media_json TEXT NOT NULL DEFAULT '[]',
      topic TEXT NOT NULL DEFAULT 'General',
      visibility TEXT NOT NULL DEFAULT 'Public',
      views_count INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS post_likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reaction TEXT NOT NULL DEFAULT 'heart',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS post_bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS followers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      following_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(follower_id, following_id),
      CHECK(follower_id != following_id)
    );

    CREATE TABLE IF NOT EXISTS stories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      image_url TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  seedIfEmpty();
}

function seedIfEmpty() {
  const count = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (count > 0) return;

  const passHash = bcrypt.hashSync('Pulse123!', 10);

  const insertUser = db.prepare(`
    INSERT INTO users (name, handle, email, password_hash, bio, location, avatar_bg, cover_gradient, verified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const bogdanId = insertUser.run(
    'Bogdan Nikitin', 'nikitinteam', 'bogdan@pulsesocial.io', passHash,
    'Design Director crafting tactile dark interfaces, motion systems, and visual stories.',
    'San Francisco, CA',
    'linear-gradient(135deg, #7C5CFF 0%, #38BDF8 100%)',
    'linear-gradient(135deg, #1E193B 0%, #311F4A 50%, #12283A 100%)',
    1
  ).lastInsertRowid;

  const georgeId = insertUser.run(
    'George Lobko', 'georgelobko', 'george@pulsesocial.io', passHash,
    'Alpine photographer & visual storyteller chasing twilight ridges and silence.',
    'Zurich, Switzerland',
    'linear-gradient(135deg, #FF6B8B 0%, #FF9F43 100%)',
    'linear-gradient(135deg, #132238 0%, #263E59 55%, #192638 100%)',
    1
  ).lastInsertRowid;

  const vitaliyId = insertUser.run(
    'Vitaliy Boyko', 'vitaliy.studio', 'vitaliy@pulsesocial.io', passHash,
    'Specialty coffee hunter, ambient synth tinkerer, and late-night product designer.',
    'Berlin, Germany',
    'linear-gradient(135deg, #2DD4BF 0%, #3B82F6 100%)',
    'linear-gradient(135deg, #142B28 0%, #1D3542 60%, #161C2C 100%)',
    0
  ).lastInsertRowid;

  const silenaId = insertUser.run(
    'Silena Park', 'silena.art', 'silena@pulsesocial.io', passHash,
    '3D motion artist & spatial audio enthusiast exploring iridescent glass and sound.',
    'Seoul, South Korea',
    'linear-gradient(135deg, #EC4899 0%, #8B5CF6 100%)',
    'linear-gradient(135deg, #2E1437 0%, #1B1C3D 60%, #111827 100%)',
    1
  ).lastInsertRowid;

  const nickId = insertUser.run(
    'Nick Shelburne', 'nickshelburne', 'nick@pulsesocial.io', passHash,
    'Systems engineer building fast local-first web apps and micro-interactions.',
    'Austin, TX',
    'linear-gradient(135deg, #F59E0B 0%, #EF4444 100%)',
    'linear-gradient(135deg, #2F1D14 0%, #24192E 60%, #131620 100%)',
    0
  ).lastInsertRowid;

  const brittniId = insertUser.run(
    'Brittni Lando', 'brittni.ux', 'brittni@pulsesocial.io', passHash,
    'Design systems lead obsessed with dark-mode typography and kinetic feedback.',
    'London, UK',
    'linear-gradient(135deg, #10B981 0%, #6366F1 100%)',
    'linear-gradient(135deg, #122923 0%, #1E2144 60%, #12151E 100%)',
    1
  ).lastInsertRowid;

  // Follow graph: Bogdan follows George, Vitaliy, Silena; others follow back
  const insertFollow = db.prepare('INSERT INTO followers (follower_id, following_id) VALUES (?, ?)');
  const edges = [
    [bogdanId, georgeId], [bogdanId, vitaliyId], [bogdanId, silenaId],
    [georgeId, bogdanId], [georgeId, silenaId], [georgeId, nickId],
    [vitaliyId, bogdanId], [vitaliyId, georgeId],
    [silenaId, bogdanId], [silenaId, brittniId],
    [nickId, bogdanId], [brittniId, bogdanId], [brittniId, silenaId]
  ];
  for (const [a, b] of edges) insertFollow.run(a, b);

  // Posts
  const insertPost = db.prepare(`
    INSERT INTO posts (user_id, content, media_json, topic, visibility, views_count, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const p1 = insertPost.run(
    georgeId,
    'Caught the last five minutes of blue-hour alpenglow above the ridge tonight. Nothing resets the creative mind quite like crisp mountain air at 3,200 meters. Shoutout to @silena.art for the color-grading LUT!',
    JSON.stringify(['/images/mountain.jpg']),
    'Hiking',
    'Public',
    6355,
    '2026-12-02 02:15:00'
  ).lastInsertRowid;

  const p2 = insertPost.run(
    silenaId,
    'Freshly rendered spatial audio concept for our dark-mode studio suite — sculpted obsidian acoustic shells suspended in iridescent glass spheres. Which lighting pass feels sharper?',
    JSON.stringify(['/images/headphones.jpg', '/images/workspace.jpg']),
    'UI/UX',
    'Public',
    4890,
    '2026-12-02 01:40:00'
  ).lastInsertRowid;

  const p3 = insertPost.run(
    vitaliyId,
    'Found a tiny underground espresso bar near Mitte serving an iced coconut matcha-espresso layered latte on dark slate. Zero bitterness, silky crema, pure midnight fuel.',
    JSON.stringify(['/images/coffee.jpg']),
    'Coffee & Lifestyle',
    'Public',
    3120,
    '2026-12-01 23:20:00'
  ).lastInsertRowid;

  const p4 = insertPost.run(
    bogdanId,
    'Late-night motion pass at the desk: dialing in spring curves (cubic-bezier 0.22, 1, 0.36, 1) for our new dark social feed cards. Ambient lamp + violet backlight = peak flow state.',
    JSON.stringify(['/images/workspace.jpg']),
    'Tech',
    'Public',
    5412,
    '2026-12-01 21:10:00'
  ).lastInsertRowid;

  const p5 = insertPost.run(
    brittniId,
    'Hot take for design teams: great dark mode is never pure #000000 everywhere. Layer midnight slate surfaces, warm 1px translucent borders, and let high-chroma reactions glow softly.',
    JSON.stringify([]),
    'UI/UX',
    'Public',
    2740,
    '2026-12-01 18:05:00'
  ).lastInsertRowid;

  // Comments
  const insertComment = db.prepare(`
    INSERT INTO comments (post_id, user_id, content, created_at) VALUES (?, ?, ?, ?)
  `);
  insertComment.run(p1, silenaId, 'That twilight ridge contrast looks unreal! The subtle cool shadow tone worked so well.', '2026-12-02 02:32:00');
  insertComment.run(p1, bogdanId, 'Incredible framing George — saving this for our moodboard!', '2026-12-02 02:45:00');
  insertComment.run(p2, bogdanId, 'The obsidian matte texture next to those glass spheres is pure perfection.', '2026-12-02 01:55:00');
  insertComment.run(p2, nickId, 'Would love to inspect the shader setup for this!', '2026-12-02 02:10:00');
  insertComment.run(p3, georgeId, 'Adding this spot to my Berlin map immediately.', '2026-12-01 23:50:00');
  insertComment.run(p4, brittniId, 'That violet rim light matches the new Pulse dark palette effortlessly.', '2026-12-01 21:35:00');

  // Likes / Reactions
  const insertLike = db.prepare('INSERT INTO post_likes (post_id, user_id, reaction) VALUES (?, ?, ?)');
  insertLike.run(p1, bogdanId, 'fire');
  insertLike.run(p1, silenaId, 'wow');
  insertLike.run(p1, vitaliyId, 'heart');
  insertLike.run(p1, brittniId, 'fire');
  insertLike.run(p2, bogdanId, 'wow');
  insertLike.run(p2, georgeId, 'fire');
  insertLike.run(p2, nickId, 'heart');
  insertLike.run(p3, bogdanId, 'love');
  insertLike.run(p3, silenaId, 'heart');
  insertLike.run(p4, georgeId, 'fire');
  insertLike.run(p4, silenaId, 'clap');
  insertLike.run(p4, brittniId, 'heart');
  insertLike.run(p5, bogdanId, 'clap');

  // Bookmarks
  db.prepare('INSERT INTO post_bookmarks (post_id, user_id) VALUES (?, ?)').run(p1, bogdanId);

  // Stories
  const insertStory = db.prepare('INSERT INTO stories (user_id, title, image_url, caption) VALUES (?, ?, ?, ?)');
  insertStory.run(georgeId, 'George L.', '/images/mountain.jpg', 'Blue-hour traverse at 3,200m');
  insertStory.run(silenaId, 'Silena P.', '/images/headphones.jpg', 'Spatial Audio Shader WIP');
  insertStory.run(vitaliyId, 'Vitaliy B.', '/images/coffee.jpg', 'Midnight Matcha Espresso Lab');
  insertStory.run(bogdanId, 'Bogdan N.', '/images/workspace.jpg', 'Kinetic Dark UI Sprint');
}
