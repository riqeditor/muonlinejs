// thegame: servidor de produção. Num endereço só, entrega o jogo (build do Vite em dist/ e os
// assets em public/) e faz a ponte WebSocket ↔ TCP em /ws?port=N para o OpenMU deste PC.
//
// Segurança (este servidor fica exposto na internet pelo Cloudflare Tunnel):
// - a ponte só conecta no OpenMU local (MU_HOST, padrão 127.0.0.1) e só nas portas do jogo;
//   o parâmetro "host" que o navegador manda é ignorado;
// - não grava o tráfego (sem log de pacotes);
// - limita conexões simultâneas por IP e no total;
// - só entrega arquivos de dentro de dist/ e public/.
//
// Uso: bun proxy/serve.ts   (PORT=8080, HOSTNAME=127.0.0.1, MU_HOST=127.0.0.1)
import type { Socket } from 'bun';
import { resolve, normalize, join } from 'node:path';

const PORT = Number(process.env.PORT || 8080);
const HOSTNAME = process.env.HOSTNAME || '127.0.0.1';
const MU_HOST = process.env.MU_HOST || '127.0.0.1';

/** Connect server (44405) e game servers (45901–45906) do OpenMU. */
const ALLOWED_PORTS = new Set([44405, 45901, 45902, 45903, 45904, 45905, 45906]);
const MAX_CONNECTIONS_TOTAL = 300;
const MAX_CONNECTIONS_PER_IP = 12;

const ROOT = resolve(import.meta.dir, '..');
const STATIC_DIRS = [join(ROOT, 'dist'), join(ROOT, 'public')];

type WsData = { port: number; ip: string; tcp?: Socket; pending: Uint8Array[]; closed: boolean };

const connectionsPerIp = new Map<string, number>();
let connectionsTotal = 0;

function clientIp(req: Request, server: { requestIP(r: Request): { address: string } | null }): string {
  return req.headers.get('cf-connecting-ip') || server.requestIP(req)?.address || 'desconhecido';
}

async function serveStatic(pathname: string): Promise<Response> {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  for (const dir of STATIC_DIRS) {
    const full = normalize(join(dir, rel));
    if (!full.startsWith(dir)) return new Response('Proibido', { status: 403 });
    const file = Bun.file(full);
    if (await file.exists()) {
      const isHtml = full.endsWith('.html');
      return new Response(file, {
        headers: {
          // O jogo (index.html) sempre atualizado; o resto pode ficar em cache por 1 dia.
          'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=86400',
        },
      });
    }
  }
  // Rotas do próprio app (ex.: /offline) caem no index.html.
  if (!rel.includes('.')) {
    const index = Bun.file(join(STATIC_DIRS[0], 'index.html'));
    if (await index.exists()) return new Response(index, { headers: { 'Cache-Control': 'no-cache' } });
  }
  return new Response('Não encontrado', { status: 404 });
}

const server = Bun.serve<WsData>({
  port: PORT,
  hostname: HOSTNAME,
  async fetch(req, srv) {
    const url = new URL(req.url);

    if (url.pathname === '/ws') {
      const port = Number(url.searchParams.get('port'));
      if (!ALLOWED_PORTS.has(port)) return new Response('Porta não permitida', { status: 403 });
      const ip = clientIp(req, srv);
      const perIp = connectionsPerIp.get(ip) ?? 0;
      if (connectionsTotal >= MAX_CONNECTIONS_TOTAL || perIp >= MAX_CONNECTIONS_PER_IP) {
        return new Response('Conexões demais', { status: 429 });
      }
      if (srv.upgrade(req, { data: { port, ip, pending: [], closed: false } })) return;
      return new Response('Falha ao abrir o WebSocket', { status: 400 });
    }

    return serveStatic(url.pathname);
  },
  websocket: {
    sendPings: true,
    maxPayloadLength: 64 * 1024,
    open(ws) {
      connectionsTotal++;
      connectionsPerIp.set(ws.data.ip, (connectionsPerIp.get(ws.data.ip) ?? 0) + 1);
      Bun.connect({
        hostname: MU_HOST,
        port: ws.data.port,
        socket: {
          open(socket) {
            if (ws.data.closed) {
              socket.end();
              return;
            }
            ws.data.tcp = socket;
            for (const chunk of ws.data.pending) socket.write(chunk);
            ws.data.pending = [];
            socket.flush();
          },
          data(_socket, data) {
            ws.send(data);
          },
          close() {
            ws.data.tcp = undefined;
            ws.close();
          },
          end() {
            ws.data.tcp = undefined;
            ws.close();
          },
          error() {
            ws.data.tcp = undefined;
            ws.close();
          },
          connectError() {
            ws.close();
          },
        },
      }).catch(() => ws.close());
    },
    message(ws, message) {
      const bytes = typeof message === 'string' ? new TextEncoder().encode(message) : new Uint8Array(message);
      if (ws.data.tcp) {
        ws.data.tcp.write(bytes);
        ws.data.tcp.flush();
      } else if (ws.data.pending.length < 64) {
        ws.data.pending.push(bytes);
      }
    },
    close(ws) {
      ws.data.closed = true;
      connectionsTotal = Math.max(0, connectionsTotal - 1);
      const left = (connectionsPerIp.get(ws.data.ip) ?? 1) - 1;
      if (left <= 0) connectionsPerIp.delete(ws.data.ip);
      else connectionsPerIp.set(ws.data.ip, left);
      ws.data.tcp?.end();
      ws.data.tcp = undefined;
    },
  },
});

console.log(`thegame no ar em http://${server.hostname}:${server.port} (OpenMU em ${MU_HOST})`);
