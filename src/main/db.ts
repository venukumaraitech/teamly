import Database from 'better-sqlite3'
import * as sqliteVec from 'sqlite-vec'

export type DB = Database.Database

const MIGRATIONS: string[] = [
  `
  CREATE TABLE teammates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    avatar TEXT NOT NULL,
    color TEXT NOT NULL,
    instructions TEXT NOT NULL DEFAULT '',
    boundaries TEXT NOT NULL DEFAULT '',
    tools TEXT NOT NULL DEFAULT '[]',
    approval_tools TEXT NOT NULL DEFAULT '[]',
    skill_ids TEXT NOT NULL DEFAULT '[]',
    model TEXT,
    status TEXT NOT NULL DEFAULT 'idle',
    created_at TEXT NOT NULL
  );
  CREATE TABLE skills (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    instructions TEXT NOT NULL,
    builtin INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE conversations (
    id TEXT PRIMARY KEY,
    teammate_id TEXT NOT NULL REFERENCES teammates(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    source TEXT NOT NULL,
    external_ref TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX conversations_ext ON conversations(external_ref);
  CREATE TABLE messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    tool_name TEXT,
    tool_call_id TEXT,
    tool_calls TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX messages_conv ON messages(conversation_id, created_at);
  CREATE TABLE tasks (
    id TEXT PRIMARY KEY,
    teammate_id TEXT NOT NULL REFERENCES teammates(id) ON DELETE CASCADE,
    conversation_id TEXT NOT NULL,
    title TEXT NOT NULL,
    source TEXT NOT NULL,
    status TEXT NOT NULL,
    result TEXT,
    error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE approvals (
    id TEXT PRIMARY KEY,
    teammate_id TEXT NOT NULL REFERENCES teammates(id) ON DELETE CASCADE,
    task_id TEXT,
    conversation_id TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    tool_input TEXT NOT NULL,
    summary TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    result TEXT,
    created_at TEXT NOT NULL,
    decided_at TEXT
  );
  CREATE TABLE activity (
    id TEXT PRIMARY KEY,
    teammate_id TEXT,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    data TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX activity_time ON activity(created_at);
  CREATE TABLE triggers (
    id TEXT PRIMARY KEY,
    teammate_id TEXT NOT NULL REFERENCES teammates(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    schedule TEXT,
    prompt TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    token TEXT,
    last_run_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE knowledge_docs (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    path TEXT,
    chunks INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE knowledge_chunks (
    rowid INTEGER PRIMARY KEY AUTOINCREMENT,
    doc_id TEXT NOT NULL REFERENCES knowledge_docs(id) ON DELETE CASCADE,
    idx INTEGER NOT NULL,
    text TEXT NOT NULL
  );
  `,
  `
  ALTER TABLE teammates ADD COLUMN listening INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE conversations ADD COLUMN group_id TEXT;
  ALTER TABLE tasks ADD COLUMN group_id TEXT;
  CREATE TABLE groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    leader_id TEXT NOT NULL,
    member_ids TEXT NOT NULL DEFAULT '[]',
    slack_channel TEXT,
    listening INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );
  CREATE INDEX conversations_group ON conversations(group_id);
  CREATE INDEX tasks_group ON tasks(group_id);
  `,
  `
  UPDATE teammates SET avatar = 'buddy:' || name WHERE avatar NOT LIKE 'buddy:%' AND avatar NOT LIKE 'face:%' AND avatar NOT LIKE 'data:image/%';
  `
]

/** Vector table is created lazily because its dimension depends on the embedding model. */
export function ensureVectorTable(db: DB, dim: number): void {
  const row = db.prepare(`SELECT value FROM meta WHERE key = 'vec_dim'`).get() as { value: string } | undefined
  if (row && Number(row.value) === dim) return
  db.exec(`DROP TABLE IF EXISTS knowledge_vec`)
  db.exec(`CREATE VIRTUAL TABLE knowledge_vec USING vec0(embedding float[${dim}] distance_metric=cosine)`)
  db.prepare(`INSERT OR REPLACE INTO meta(key, value) VALUES ('vec_dim', ?)`).run(String(dim))
}

export function openDatabase(file: string): DB {
  const db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  sqliteVec.load(db)
  db.exec(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`)
  const current = Number(
    (db.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as { value: string } | undefined)?.value ?? 0
  )
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v])
      db.prepare(`INSERT OR REPLACE INTO meta(key, value) VALUES ('schema_version', ?)`).run(String(v + 1))
    })()
  }
  return db
}
