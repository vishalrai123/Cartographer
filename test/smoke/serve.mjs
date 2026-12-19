// Serves a smoke project on a fixed port until killed: node test/smoke/serve.mjs <dir> [port]
import { startServer } from '../fixtures/serve.mjs';
const s = await startServer(process.argv[2] ?? '.', { port: Number(process.argv[3] ?? 4317) });
console.log(`serving ${process.argv[2]} at ${s.url}`);
