/*
 * Lists every shader the Animation experience uses, for compileAhead() in public/nootturno-experience/index.html.
 * Run it again after changing that experience's shaders:
 *   1. empty public/nootturno-experience/assets/shaders/studio-shaders.json to []
 *   2. start the site, and Chrome with --headless=new --remote-debugging-port=9333 --use-angle=d3d11
 *   3. node scripts/capture-studio-shaders.mjs [http://localhost:5180]
 */
import fs from 'node:fs';

const site = process.argv[2] ?? 'http://localhost:5180';
const out = new URL('../public/nootturno-experience/assets/shaders/studio-shaders.json', import.meta.url);
const hook = `(() => {
  const P = WebGL2RenderingContext.prototype, source = new WeakMap(), parts = new WeakMap();
  const { shaderSource, attachShader, linkProgram } = P;
  window.__programs = [];
  P.shaderSource = function (s, text) { source.set(s, text); return shaderSource.call(this, s, text); };
  P.attachShader = function (p, s) { parts.set(p, [...(parts.get(p) ?? []), source.get(s)]); return attachShader.call(this, p, s); };
  P.linkProgram = function (p) { window.__programs.push(parts.get(p)); return linkProgram.call(this, p); };
})()`;

const pages = await (await fetch('http://127.0.0.1:9333/json')).json();
const socket = new WebSocket(pages.find((page) => page.type === 'page').webSocketDebuggerUrl);
await new Promise((resolve) => { socket.onopen = resolve; });
let id = 0;
const waiting = new Map();
socket.onmessage = ({ data }) => { const m = JSON.parse(data); waiting.get(m.id)?.(m.result); waiting.delete(m.id); };
const send = (method, params = {}) => new Promise((resolve) => { waiting.set(++id, resolve); socket.send(JSON.stringify({ id, method, params })); });
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: hook });
await send('Page.navigate', { url: `${site}/nootturno-experience/index.html` });
await sleep(12000);
for (let i = 0; i < 60; i++) {            // scroll through it, so everything that appears later is met too
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 600, y: 400, deltaX: 0, deltaY: 400 });
    await sleep(200);
}
const { result } = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.__programs)', returnByValue: true });
const unique = [...new Map(JSON.parse(result.value).map((pair) => [pair.join(''), pair])).values()];
fs.writeFileSync(out, JSON.stringify(unique));
console.log(`${unique.length} shaders`);
socket.close();
