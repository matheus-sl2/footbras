import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function hashPin(pin: string, roomCode: string): string {
  return createHash('sha256')
    .update(`footbras:${roomCode}:${pin.trim()}`)
    .digest('hex');
}

export function verifyPin(
  pin: string,
  roomCode: string,
  expectedHash: string,
): boolean {
  const actual = Buffer.from(hashPin(pin, roomCode), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function generateSessionToken(): string {
  return randomBytes(24).toString('hex');
}

export function generateRoomCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `FOOT-${num}`;
}
