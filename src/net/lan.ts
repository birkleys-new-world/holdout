// Same-wifi play in the browser: the menu's "Local games" list, and copying on plain http.
import { PROTOCOL } from './protocol.ts';

interface Listed { name: string; ip?: string; port: number; code: string; players: number; max: number; playing: boolean; protocol: number }
export interface Listing { games: Listed[]; self?: Listed }

/** navigator.clipboard only exists on https and localhost, so a LAN address needs the old way. */
export async function copyText(box: HTMLInputElement): Promise<boolean> {
  box.select();
  try { if (navigator.clipboard) { await navigator.clipboard.writeText(box.value); return true; } } catch { /* refused: try the old way */ }
  try { box.select(); return document.execCommand('copy'); } catch { return false; }
}
export function copyButton(button: HTMLElement, box: HTMLInputElement, label: string) {
  button.addEventListener('click', () => void copyText(box).then(ok => { button.textContent = ok ? 'Copied' : 'Press Ctrl+C'; setTimeout(() => { button.textContent = label; }, 1600); }));
}

/** The rows to show. An empty `to` means join on this same server; null means the versions differ. */
export function rows(data: Listing, protocol = PROTOCOL) {
  return [...(data.self ? [data.self] : []), ...data.games].map(g => ({
    name: String(g.name), info: `${g.players}/${g.max} players, ${g.playing ? 'playing' : 'in the lobby'}`,
    to: g.protocol !== protocol ? null : `${g.ip ? `http://${g.ip}:${g.port}` : ''}/#join=${encodeURIComponent(g.code)}`,
  }));
}

/** Keeps the list on the normal menu up to date. Gives up where there is no /lan.json (static hosting, vite dev, through the tunnel). */
export function findGames() {
  if (/[#&](host|join|practice)=/.test(location.hash)) return;
  const box = document.getElementById('lanbox'), list = document.getElementById('langames'); if (!box || !list) return;
  const home = box.parentElement!, after = box.nextSibling, away = !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  let shown = '';
  const draw = (data: Listing) => {
    const all = rows(data), key = JSON.stringify(all); if (key === shown) return; shown = key; // redrawing would take the focus from a button
    box.hidden = !all.length;
    list.replaceChildren(...all.map(r => {
      const li = document.createElement('li'), name = document.createElement('b'), info = document.createElement('small');
      name.textContent = r.name; info.textContent = r.info; li.append(name, info);
      if (r.to === null) { const no = document.createElement('em'); no.textContent = 'different version'; li.append(no); return li; }
      const join = document.createElement('button'), url = new URL(r.to, location.origin); join.className = 'second'; join.textContent = 'Join';
      join.addEventListener('click', () => { location.assign(url); if (url.origin === location.origin) location.reload(); }); // only the part after # changes here
      li.append(join); return li;
    }));
    // Opened from another device's address: this is what they came for.
    if (away && all.length) home.prepend(box); else home.insertBefore(box, after);
  };
  const poll = async () => {
    const menu = document.getElementById('menu')!.classList.contains('show') && !document.body.matches('.ingame, .begun');
    if (menu && !document.hidden) {
      try {
        const res = await fetch('lan.json', { cache: 'no-store', signal: AbortSignal.timeout?.(4000) });
        if (!res.ok || !res.headers.get('content-type')?.includes('json')) { draw({ games: [] }); return; }
        draw(await res.json() as Listing);
      } catch { draw({ games: [] }); }
    }
    setTimeout(poll, 3000);
  };
  void poll();
}
