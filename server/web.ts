// The built game's files: revalidated by ETag, and squeezed once for friends on slow lines.
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.webm': 'video/webm', '.wav': 'audio/wav' };
/** Worth compressing; pictures, sound and video already are. */
const SQUEEZE = new Set(['.js', '.css', '.html', '.svg', '.wasm', '.bin']);
const br = promisify(brotliCompress), gz = promisify(gzip);
/** On the thread pool, so the game loop never waits for it. */
export const ENCODERS = {
  br: (b: Buffer) => br(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } }),
  gzip: (b: Buffer) => gz(b, { level: 9 }),
};
interface Entry { tag: string; raw: Promise<Buffer>; br?: Buffer; gzip?: Buffer }

function accepts(header: string, name: string) {
  return header.split(',').some(part => { const [n, ...rest] = part.trim().toLowerCase().split(';'); return n === name && !rest.some(r => /^\s*q=0(\.0*)?\s*$/.test(r)); });
}

export function serveFile(dist: string): (req: IncomingMessage, res: ServerResponse) => void {
  const root = normalize(dist + sep), cache = new Map<string, Entry>();
  const load = (file: string, tag: string) => {
    const old = cache.get(file); if (old?.tag === tag) return old;
    const e: Entry = { tag, raw: readFile(file) }; cache.set(file, e);
    e.raw.then(raw => { if (raw.length < 1024) return; for (const k of ['br', 'gzip'] as const) ENCODERS[k](raw).then(b => { if (b.length < raw.length) e[k] = b; }, () => {}); },
      () => { if (cache.get(file) === e) cache.delete(file); });
    return e;
  };
  const serve = async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname), file = normalize(join(root, path === '/' ? 'index.html' : path));
    if (!file.startsWith(root) || file.slice(root.length - 1).includes(sep + '.')) { res.writeHead(404).end(); return; }
    const s = await stat(file); if (!s.isFile()) throw new Error('not a file');
    const ext = extname(file), squeeze = SQUEEZE.has(ext), tag = `W/"${s.size.toString(16)}-${Math.floor(s.mtimeMs).toString(16)}"`; // weak: one tag for every encoding of the same file
    const head: Record<string, string | number> = { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', etag: tag };
    if (squeeze) head.vary = 'Accept-Encoding';
    const seen = String(req.headers['if-none-match'] ?? '').split(',').map(t => t.trim().replace(/^W\//, ''));
    if (seen.includes(tag.slice(2))) { res.writeHead(304, head).end(); return; }
    const e = squeeze ? load(file, tag) : null, want = String(req.headers['accept-encoding'] ?? '');
    const enc = e?.br && accepts(want, 'br') ? 'br' : e?.gzip && accepts(want, 'gzip') ? 'gzip' : null;
    const body = enc ? e![enc]! : e ? await e.raw : req.method === 'HEAD' ? null : await readFile(file);
    if (enc) head['content-encoding'] = enc;
    head['content-length'] = body ? body.length : s.size;
    res.writeHead(200, head).end(req.method === 'HEAD' ? undefined : body!);
  };
  return (req, res) => { serve(req, res).catch(() => { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); }); };
}
