import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createGzip, gzipSync } from 'node:zlib';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import Fastify from 'fastify';
import type {
  ClientMessage,
  ClubPackData,
  PackForeignClubEntry,
  WorldMode,
} from '@footbras/shared';
import { validateClubPack } from '@footbras/shared';
import { RoomManager } from './room-manager.js';
import { PostgresRoomRepository } from './storage/postgres-repository.js';
import type { RoomRepository } from './storage/repository.js';
import { SqliteRoomRepository } from './storage/sqlite-repository.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export function loadDefaultPack(): ClubPackData {
  const candidates = [
    resolve(__dirname, '../../../data/default-pack/brazil-clubs.json'),
    resolve(process.cwd(), 'data/default-pack/brazil-clubs.json'),
    resolve(process.cwd(), '../../data/default-pack/brazil-clubs.json'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      const raw = JSON.parse(readFileSync(candidate, 'utf-8'));
      const check = validateClubPack(raw);
      if (!check.valid || !check.pack) {
        throw new Error(`Pacote padrão inválido: ${check.errors.join(', ')}`);
      }
      const foreignFullPath = resolve(dirname(candidate), 'foreign-leagues.json');
      const saFallbackPath = resolve(dirname(candidate), 'south-america-clubs.json');
      const foreignPath = existsSync(foreignFullPath) ? foreignFullPath : saFallbackPath;
      if (existsSync(foreignPath)) {
        const saRaw = JSON.parse(readFileSync(foreignPath, 'utf-8')) as {
          foreignClubs?: PackForeignClubEntry[];
        };
        if (Array.isArray(saRaw.foreignClubs)) {
          check.pack.foreignClubs = saRaw.foreignClubs;
        }
      }
      return check.pack;
    }
  }
  throw new Error('Arquivo brazil-clubs.json não encontrado.');
}

export interface CreateServerOptions {
  sqlitePath?: string;
  databaseUrl?: string;
  defaultPack?: ClubPackData;
}

export async function createFootbrasServer(options: CreateServerOptions = {}) {
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  let repo: RoomRepository;

  if (databaseUrl && databaseUrl.startsWith('postgres')) {
    repo = new PostgresRoomRepository(databaseUrl);
  } else {
    const dbPath =
      options.sqlitePath ??
      process.env.SQLITE_PATH ??
      resolve(__dirname, '../data/footbras.sqlite');
    repo = new SqliteRoomRepository(dbPath);
  }

  await repo.init();
  const pack = options.defaultPack ?? loadDefaultPack();
  const roomManager = new RoomManager(repo, pack);

  const app = Fastify({ logger: false, bodyLimit: 8 * 1024 * 1024 });
  await app.register(cors, { origin: true });

  // Built-in lightweight gzip compression for HTTP responses & static JS/CSS assets
  app.addHook('onSend', async (request, reply, payload) => {
    const acceptEnc = request.headers['accept-encoding'];
    if (
      !payload ||
      reply.getHeader('content-encoding') ||
      typeof acceptEnc !== 'string' ||
      !acceptEnc.includes('gzip')
    ) {
      return payload;
    }
    const contentType = String(reply.getHeader('content-type') ?? '');
    const compressible =
      contentType.includes('javascript') ||
      contentType.includes('text/') ||
      contentType.includes('json') ||
      contentType.includes('svg');
    if (!compressible) return payload;

    if (typeof payload === 'string' || Buffer.isBuffer(payload)) {
      if (payload.length < 1024) return payload;
      reply.removeHeader('content-length');
      reply.header('content-encoding', 'gzip');
      reply.header('vary', 'Accept-Encoding');
      return gzipSync(payload);
    }
    if (payload instanceof Readable) {
      reply.removeHeader('content-length');
      reply.header('content-encoding', 'gzip');
      reply.header('vary', 'Accept-Encoding');
      return payload.pipe(createGzip());
    }
    return payload;
  });
  await app.register(websocket, {
    options: { maxPayload: 10 * 1024 * 1024, perMessageDeflate: true },
  });

  app.get('/health', async () => ({ ok: true, service: 'footbras-server' }));

  app.get('/api/packs/default', async () => pack);

  app.post('/api/packs/validate', async (request, reply) => {
    const check = validateClubPack(request.body);
    if (!check.valid || !check.pack) {
      return reply.code(400).send({ valid: false, errors: check.errors });
    }
    return {
      valid: true,
      errors: [],
      summary: {
        name: check.pack.name,
        version: check.pack.version,
        brazilClubs: check.pack.clubs.length,
        foreignClubs: check.pack.foreignClubs?.length ?? 0,
      },
    };
  });

  app.get<{ Params: { code: string } }>(
    '/api/rooms/:code',
    async (request, reply) => {
      const summary = await roomManager.getRoomSummary(request.params.code);
      if (!summary) {
        return reply.code(404).send({ error: 'Sala não encontrada.' });
      }
      return summary;
    },
  );

  app.post<{
    Body: {
      roomName?: string;
      hostName: string;
      hostPin: string;
      seed?: number;
      customPack?: ClubPackData;
      worldMode?: WorldMode;
      primaryLeagueName?: string;
    };
  }>('/api/rooms', async (request, reply) => {
    try {
      const result = await roomManager.createRoom(request.body);
      return reply.code(201).send(result);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Erro ao criar sala.',
      });
    }
  });

  app.post<{
    Params: { code: string };
    Body: { managerName: string; pin: string };
  }>('/api/rooms/:code/join', async (request, reply) => {
    try {
      const result = await roomManager.joinRoom({
        code: request.params.code,
        managerName: request.body.managerName,
        pin: request.body.pin,
      });
      return reply.code(200).send(result);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Erro ao entrar na sala.',
      });
    }
  });

  app.get('/ws', { websocket: true }, async (socket, request) => {
    const query = request.query as { code?: string; token?: string };
    const token = query.token ?? '';

    const session = await roomManager.attachSocket(token, socket);
    if (!session) {
      socket.send(
        JSON.stringify({
          type: 'error',
          code: 'UNAUTHORIZED',
          message: 'Sessão inválida ou expirada. Entre novamente na sala.',
        }),
      );
      socket.close(4003, 'Unauthorized');
      return;
    }

    socket.on('message', (raw: Buffer | string) => {
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf-8');
        const msg = JSON.parse(text) as ClientMessage;
        void roomManager.handleMessage(session.code, session.managerId, msg);
      } catch {
        socket.send(
          JSON.stringify({
            type: 'error',
            code: 'BAD_MESSAGE',
            message: 'Mensagem inválida.',
          }),
        );
      }
    });

    socket.on('close', () => {
      roomManager.detachSocket(session.code, session.managerId, socket);
    });
  });

  // Serve built web app in production if available
  const webDistCandidates = [
    resolve(__dirname, '../../web/dist'),
    resolve(process.cwd(), 'apps/web/dist'),
  ];
  const webDist = webDistCandidates.find((p) => existsSync(p));
  if (webDist && process.env.SERVE_WEB !== 'false') {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      setHeaders: (res, filePath) => {
        if (filePath.includes('assets')) {
          // Hashed Vite assets can be cached aggressively to save bandwidth
          res.header('Cache-Control', 'public, max-age=2592000, immutable');
        } else {
          res.header('Cache-Control', 'no-cache');
        }
      },
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api') || req.url.startsWith('/ws')) {
        return reply.code(404).send({ error: 'Rota não encontrada.' });
      }
      return reply.sendFile('index.html');
    });
  }

  app.addHook('onClose', async () => {
    await roomManager.closeAll();
    await repo.close();
  });

  return { app, roomManager, repo };
}
