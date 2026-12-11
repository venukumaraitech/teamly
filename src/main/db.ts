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
  UPDATE teammates SET avatar = 'face:' || name WHERE avatar NOT LIKE 'buddy:%' AND avatar NOT LIKE 'face:%' AND avatar NOT LIKE 'data:image/%';
  `,
  `
  ALTER TABLE skills ADD COLUMN source TEXT;
  ALTER TABLE teammates ADD COLUMN work_dir TEXT;
  ALTER TABLE teammates ADD COLUMN risk_check INTEGER NOT NULL DEFAULT 1;
  `,
  `
  ALTER TABLE teammates ADD COLUMN kind TEXT NOT NULL DEFAULT 'teammate';
  ALTER TABLE teammates ADD COLUMN avatar_setup TEXT;
  CREATE TABLE flows (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    steps TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE flow_runs (
    id TEXT PRIMARY KEY,
    flow_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
    input TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    steps TEXT NOT NULL DEFAULT '[]',
    result TEXT,
    error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX flow_runs_flow ON flow_runs(flow_id, created_at);
  CREATE TABLE recordings (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    start_url TEXT NOT NULL,
    steps TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );
  `,
  `
  ALTER TABLE teammates ADD COLUMN model_options TEXT;
  DELETE FROM approvals WHERE conversation_id NOT IN (SELECT id FROM conversations);
  DELETE FROM tasks WHERE conversation_id NOT IN (SELECT id FROM conversations);
  `,
  // Teammates that can write files also get the built-in PowerPoint and PDF makers.
  `
  UPDATE teammates SET tools = json_insert(tools, '$[#]', 'create_presentation')
    WHERE EXISTS (SELECT 1 FROM json_each(teammates.tools) WHERE value = 'write_file')
      AND NOT EXISTS (SELECT 1 FROM json_each(teammates.tools) WHERE value = 'create_presentation');
  UPDATE teammates SET tools = json_insert(tools, '$[#]', 'create_pdf')
    WHERE EXISTS (SELECT 1 FROM json_each(teammates.tools) WHERE value = 'write_file')
      AND NOT EXISTS (SELECT 1 FROM json_each(teammates.tools) WHERE value = 'create_pdf');
  `,
  // Word, Excel and file conversion for the same teammates.
  `
  UPDATE teammates SET tools = json_insert(tools, '$[#]', 'create_document')
    WHERE EXISTS (SELECT 1 FROM json_each(teammates.tools) WHERE value = 'write_file')
      AND NOT EXISTS (SELECT 1 FROM json_each(teammates.tools) WHERE value = 'create_document');
  UPDATE teammates SET tools = json_insert(tools, '$[#]', 'create_spreadsheet')
    WHERE EXISTS (SELECT 1 FROM json_each(teammates.tools) WHERE value = 'write_file')
      AND NOT EXISTS (SELECT 1 FROM json_each(teammates.tools) WHERE value = 'create_spreadsheet');
  UPDATE teammates SET tools = json_insert(tools, '$[#]', 'convert_file')
    WHERE EXISTS (SELECT 1 FROM json_each(teammates.tools) WHERE value = 'write_file')
      AND NOT EXISTS (SELECT 1 FROM json_each(teammates.tools) WHERE value = 'convert_file');
  `,
  `
  UPDATE teammates SET avatar = 'face:' || name WHERE avatar LIKE 'buddy:%';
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
  // In a packaged app the extension's .dll/.so/.dylib is unpacked next to app.asar;
  // SQLite can't load a native library from inside the archive.
  db.loadExtension(sqliteVec.getLoadablePath().replace(/app\.asar([\\/])/, 'app.asar.unpacked$1'))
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
