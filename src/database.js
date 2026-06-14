import initSqlJs from "sql.js";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { randomUUID } from "crypto";

const DB_PATH = "./whatsapp.db";

let db;

export async function initDB() {
  const SQL = await initSqlJs();

  if (existsSync(DB_PATH)) {
    const fileBuffer = readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      phone_number TEXT,
      api_token TEXT UNIQUE NOT NULL,
      auth_folder TEXT UNIQUE NOT NULL,
      status TEXT DEFAULT 'disconnected',
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS message_log (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      to_number TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      sent_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  saveDB();
  console.log("✅ Database initialized");
}

export function saveDB() {
  const data = db.export();
  writeFileSync(DB_PATH, Buffer.from(data));
}

// ── User CRUD ──────────────────────────────────────────────────────────────

export function createUser(label) {
  const id = randomUUID();
  const api_token = "wapi_" + randomUUID().replace(/-/g, "");
  const auth_folder = `auth_${id.split("-")[0]}`;

  db.run(
    `INSERT INTO users (id, label, api_token, auth_folder) VALUES (?, ?, ?, ?)`,
    [id, label, api_token, auth_folder]
  );
  saveDB();

  return getUserById(id);
}

export function getUserByToken(api_token) {
  const stmt = db.prepare(`SELECT * FROM users WHERE api_token = ?`);
  stmt.bind([api_token]);
  if (stmt.step()) {
    return stmt.getAsObject();
  }
  return null;
}

export function getUserById(id) {
  const stmt = db.prepare(`SELECT * FROM users WHERE id = ?`);
  stmt.bind([id]);
  if (stmt.step()) {
    return stmt.getAsObject();
  }
  return null;
}

export function getAllUsers() {
  const results = [];
  const stmt = db.prepare(`SELECT * FROM users ORDER BY created_at DESC`);
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  return results;
}

export function updateUserStatus(id, status, phone_number = null) {
  if (phone_number) {
    db.run(`UPDATE users SET status = ?, phone_number = ? WHERE id = ?`, [
      status,
      phone_number,
      id,
    ]);
  } else {
    db.run(`UPDATE users SET status = ? WHERE id = ?`, [status, id]);
  }
  saveDB();
}

export function deleteUser(id) {
  db.run(`DELETE FROM users WHERE id = ?`, [id]);
  saveDB();
}

// ── Message Log ─────────────────────────────────────────────────────────────

export function logMessage(user_id, to_number, message, status = "sent") {
  const id = randomUUID();
  db.run(
    `INSERT INTO message_log (id, user_id, to_number, message, status) VALUES (?, ?, ?, ?, ?)`,
    [id, user_id, to_number, message, status]
  );
  saveDB();
  return id;
}

export function getMessageLogs(user_id, limit = 50) {
  const results = [];
  const stmt = db.prepare(
    `SELECT * FROM message_log WHERE user_id = ? ORDER BY sent_at DESC LIMIT ?`
  );
  stmt.bind([user_id, limit]);
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  return results;
}
