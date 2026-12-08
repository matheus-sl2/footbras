import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { RoomState } from '@footbras/shared';
import type { RoomRepository } from './repository.js';

export class SqliteRoomRepository implements RoomRepository {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
  }

  async init(): Promise<void> {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        updated_at INTEGER NOT NULL,
        payload TEXT NOT NULL
      );
    `);
  }

  async save(room: RoomState): Promise<void> {
    const stmt = this.db.prepare(`
      INSERT INTO rooms (code, updated_at, payload)
      VALUES (?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET
        updated_at = excluded.updated_at,
        payload = excluded.payload
    `);
    stmt.run(room.code, room.updatedAt, JSON.stringify(room));
  }

  async load(code: string): Promise<RoomState | null> {
    const stmt = this.db.prepare('SELECT payload FROM rooms WHERE code = ?');
    const row = stmt.get(code) as { payload: string } | undefined;
    if (!row) return null;
    return JSON.parse(row.payload) as RoomState;
  }

  async exists(code: string): Promise<boolean> {
    const stmt = this.db.prepare('SELECT 1 AS ok FROM rooms WHERE code = ?');
    return Boolean(stmt.get(code));
  }

  async close(): Promise<void> {
    this.db.close();
  }
}
