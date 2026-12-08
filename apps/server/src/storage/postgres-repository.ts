import { Pool } from 'pg';
import type { RoomState } from '@footbras/shared';
import type { RoomRepository } from './repository.js';

export class PostgresRoomRepository implements RoomRepository {
  private pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      ssl: connectionString.includes('localhost')
        ? false
        : { rejectUnauthorized: false },
    });
  }

  async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        updated_at BIGINT NOT NULL,
        payload JSONB NOT NULL
      );
    `);
  }

  async save(room: RoomState): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO rooms (code, updated_at, payload)
      VALUES ($1, $2, $3::jsonb)
      ON CONFLICT (code) DO UPDATE SET
        updated_at = EXCLUDED.updated_at,
        payload = EXCLUDED.payload
      `,
      [room.code, room.updatedAt, JSON.stringify(room)],
    );
  }

  async load(code: string): Promise<RoomState | null> {
    const res = await this.pool.query<{ payload: RoomState }>(
      'SELECT payload FROM rooms WHERE code = $1',
      [code],
    );
    return res.rows[0]?.payload ?? null;
  }

  async exists(code: string): Promise<boolean> {
    const res = await this.pool.query(
      'SELECT 1 FROM rooms WHERE code = $1',
      [code],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
