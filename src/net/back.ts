// After a dropped connection: wait until the host answers before reloading, so a friend never lands on a browser error page.
export async function waitForHost(url: string, get: typeof fetch = fetch, sleep = (ms: number) => new Promise<unknown>(r => setTimeout(r, ms))) {
  for (let wait = 1500; ; wait = Math.min(5000, wait * 1.5)) {
    await sleep(wait);
    try { if ((await get(url, { cache: 'no-store', signal: AbortSignal.timeout(6000) })).ok) return; } catch { /* not there yet */ }
  }
}
