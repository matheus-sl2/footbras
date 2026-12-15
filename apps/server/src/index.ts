import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFootbrasServer } from './server.js';

// Load optional root .env (e.g. Neon DATABASE_URL) using Node 24 built-in loadEnvFile
const __dirname = dirname(fileURLToPath(import.meta.url));
for (const envCandidate of [
  resolve(__dirname, '../../../.env'),
  resolve(process.cwd(), '.env'),
]) {
  if (existsSync(envCandidate)) {
    try {
      process.loadEnvFile(envCandidate);
    } catch {
      // Ignore malformed env file
    }
    break;
  }
}

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '0.0.0.0';

const { app } = await createFootbrasServer();

await app.listen({ port, host });
console.log(`Footbras server rodando em http://${host}:${port}`);
