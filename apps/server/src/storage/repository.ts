import type { RoomState } from '@footbras/shared';

export interface RoomRepository {
  init(): Promise<void>;
  save(room: RoomState): Promise<void>;
  load(code: string): Promise<RoomState | null>;
  exists(code: string): Promise<boolean>;
  close(): Promise<void>;
}
