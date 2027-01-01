// Which graphics card the browser is drawing with, and whether it is drawing without one.
/** Names that mean the processor is doing the graphics card's work. */
const SOFT = /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render|basic display adapter|\bwarp\b/i;
export const softwareGpu = (name: string) => SOFT.test(name);
/** "ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)" -> "Intel(R) UHD Graphics 620, D3D11". */
export function shortGpu(name: string) {
  const m = /^ANGLE \([^,]*, (.*), ([^,)]*)\)$/.exec(name), card = m ? m[1] : name, api = m && /D3D\d*|OpenGL|Vulkan|Metal/.exec(`${m[2]} ${m[1]}`)?.[0];
  const s = card.replace(/^ANGLE Metal Renderer: /, '').replace(/ \(0x[0-9A-Fa-f]+\)| Direct3D\S*| vs_\S+| ps_\S+/g, '').trim();
  return `${s.length > 48 ? s.slice(0, 47) + '…' : s}${api ? `, ${api}` : ''}`;
}
type Gl = { RENDERER: number; getParameter(p: number): unknown; getExtension(n: string): any };
export function gpuName(gl: Gl) {
  const x = gl.getExtension('WEBGL_debug_renderer_info');
  return String((x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
}
/** Ask a throwaway context, before any scene is built. null: the browser would not give one at all. */
export function probeGpu(): string | null {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }); if (!gl) return null;
  const name = gpuName(gl); gl.getExtension('WEBGL_lose_context')?.loseContext(); return name;
}
/** What to tell someone whose computer is not using its graphics card. */
export const softwareNote = (agent: string) => agent.includes('HoldoutDesktop/')
  ? 'Holdout is not using your graphics card, so it will be slow. Update your graphics driver, then start the game again.'
  : 'Your browser is not using your graphics card, so the game will be slow. In Chrome or Edge open Settings, then System, turn on "Use graphics acceleration when available" and restart the browser.';
