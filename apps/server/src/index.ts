import { createFootbrasServer } from './server.js';

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '0.0.0.0';

const { app } = await createFootbrasServer();

await app.listen({ port, host });
console.log(`Footbras server rodando em http://${host}:${port}`);
