// The home screen. Everything it can do is in preload.cjs.
(async () => {
  const app = window.home, $ = id => document.getElementById(id);
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), info = gl && gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
  // "ANGLE (vendor, card (id) Direct3D11 ..., D3D11)" -> "card"
  const card = renderer.replace(/^ANGLE \([^,]*, (.*), [^,]*\)$/, '$1').replace(/ Direct3D.*$| \(0x[0-9a-f]+\)/gi, '');

  $('host').addEventListener('click', () => { $('notice').textContent = 'Starting'; void app.host(); });
  $('solo').addEventListener('click', () => { $('notice').textContent = 'Starting'; void app.solo(); });
  $('apply').addEventListener('click', () => { $('apply').disabled = true; $('updatetext').textContent = 'Restarting to update'; void app.apply(); });
  $('joinform').addEventListener('submit', async e => {
    e.preventDefault();
    if (!await app.join($('link').value)) $('linkerror').textContent = 'That is not a Holdout link. It looks like https://some-words.trycloudflare.com/#join=... or, on this wifi, 192.168.1.20:5200.';
  });

  const state = await app.state(renderer);
  $('notice').textContent = state.notice;
  $('version').textContent = `Version ${state.version}`;
  $('tunnel').textContent = state.tunnel ? 'Hosting gives you a link for friends anywhere.' : 'No friends link yet: cloudflared is not installed (see the README). Hosting for this wifi works.';
  $('gfx').classList.toggle('bad', state.software);
  $('gfx').textContent = !state.software ? `Graphics: ${card}`
    : `Warning: this PC is drawing without its graphics card (${card || 'no 3D available'}). The game will be very slow or not start. Update the graphics driver from the maker (NVIDIA, AMD or Intel), then restart.`;

  let shown = '';
  const poll = async () => {
    const games = await app.games(), key = JSON.stringify(games);
    if (key !== shown) {
      shown = key; $('none').hidden = games.length > 0;
      $('games').replaceChildren(...games.map(g => {
        const li = document.createElement('li'), name = document.createElement('b'), text = document.createElement('span'), join = document.createElement('button');
        name.textContent = g.name; text.textContent = g.info; join.className = 'second'; join.textContent = 'Join'; join.addEventListener('click', () => void app.joinFound(g.id));
        li.append(name, text, join); return li;
      }));
    }
    setTimeout(poll, 3000);
  };
  document.body.dataset.renderer = renderer; document.body.dataset.ready = '1';
  void poll();

  let last = '';
  const updates = async () => {
    const u = await app.update(), key = JSON.stringify(u);
    if (key !== last) { last = key; $('updatetext').textContent = u.text; $('update').classList.toggle('ready', u.ready); $('apply').hidden = !u.ready; $('apply').disabled = false; }
    setTimeout(updates, 1000);
  };
  void updates();
})();
