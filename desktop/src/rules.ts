// Plain rules for the desktop app: which addresses it may open, its arguments, its port, where the tunnel program is.
// No Electron and no sockets here, so test/desktop.test.ts can check them.
import { win32 } from 'node:path';

/** Canonical dotted IPv4 in 10/8, 172.16/12 or 192.168/16. */
function privateIp(h: string) {
  const m = /^(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/.exec(h); if (!m) return false;
  const [a, b, c, d] = m.slice(1).map(Number);
  return a < 256 && b < 256 && c < 256 && d < 256 && (a === 10 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168));
}
const localName = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === 'holdout.local' || privateIp(h);
const tunnelName = (h: string) => /^[a-z0-9]+(-[a-z0-9]+)*\.trycloudflare\.com$/.test(h) && h !== 'api.trycloudflare.com';

/** The URL if the game window may open it, else null. The host must be written plainly: no userinfo, IPv6, escapes or number tricks. */
export function gameUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string' || raw.length > 2048 || /[\s\\\x00-\x1f\x7f]/.test(raw)) return null;
  const m = /^(https?):\/\/([a-z0-9.-]+)(?::(\d{1,5}))?(?:[/?#]|$)/i.exec(raw); if (!m) return null;
  const scheme = m[1].toLowerCase(), host = m[2].toLowerCase(), port = m[3] === undefined ? null : Number(m[3]);
  if (port !== null && (port < 1 || port > 65535)) return null;
  if (!(localName(host) || (scheme === 'https' && tunnelName(host) && (port === null || port === 443)))) return null;
  try { const url = new URL(raw); return url.hostname === host && !url.username && !url.password ? url : null; } catch { return null; }
}

/** What was pasted into 'Join with a link': a friends link, or the plain address of a game on this wifi. */
export function joinLink(text: unknown): string | null {
  if (typeof text !== 'string' || text.length > 300) return null;
  let s = text.trim(); if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = (/^[a-z0-9-]+\.trycloudflare\.com(?![^/?#:])/i.test(s) ? 'https://' : 'http://') + s;
  const url = gameUrl(s); if (!url || url.pathname !== '/' || url.search || !(url.hash === '' || /^#join=[\w-]{1,64}$/.test(url.hash))) return null;
  return url.href;
}

/** What a game page may ask for: holding the mouse, full screen, and the Copy button. */
export const mayHave = (permission: string, from: unknown) => ['pointerLock', 'fullscreen', 'clipboard-sanitized-write'].includes(permission) && gameUrl(from) !== null;

export const parseArgs = (argv: readonly string[]) => ({ smoke: argv.includes('--smoke') });

/** Never shipped: any intro song but the public domain intro/music.ogg (the intro runs silent without one), and the preview videos. */
export const unshippable = (path: string) => /(^|\/)intro\/music\.[^/]*$|(^|\/)docs\/intro\/.*\.mp4$|intro-preview[^/]*$/i.test(path.replace(/\\/g, '/').replace(/(^|\/)intro\/music\.ogg$/, ''));

export const PORT = 5200;
/** The usual port if it is free, otherwise any free one. `probe(p)` gives the port it could take (0 asks for any) or null. */
export async function choosePort(probe: (port: number) => Promise<number | null>, usual = PORT): Promise<number> {
  const port = await probe(usual) ?? await probe(0);
  if (port === null) throw new Error('No free port');
  return port;
}

/** cloudflared.exe in the PATH or where winget and its installer put it. Only full paths: never the current folder. */
export function findTunnel(env: Record<string, string | undefined>, exists: (path: string) => boolean): string | null {
  const get = (name: string) => Object.entries(env).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
  const at = (root: string | undefined, ...rest: string[]) => root ? win32.join(root, ...rest) : '';
  const dirs = [...(get('PATH') ?? '').split(';').map(d => d.replace(/^"(.*)"$/, '$1')),
    at(get('ProgramFiles'), 'cloudflared'), at(get('ProgramFiles(x86)'), 'cloudflared'), at(get('ProgramW6432'), 'cloudflared'),
    at(get('LOCALAPPDATA'), 'Microsoft', 'WinGet', 'Links'), at(get('ProgramFiles'), 'WinGet', 'Links')];
  for (const d of dirs) { if (!/^[a-z]:[\\/]/i.test(d)) continue; const file = win32.join(d, 'cloudflared.exe'); if (exists(file)) return file; }
  return null;
}

/** True when drawing is done by the processor, not a graphics card. An empty renderer means no 3D at all. */
export const softwareDrawing = (renderer: string) => !renderer || /swiftshader|llvmpipe|softpipe|software|basic render|\bwarp\b/i.test(renderer);
