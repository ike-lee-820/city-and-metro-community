// 逐位验证 Rust/WASM 地铁最短路内核与原版 JS metroTree 的输出完全一致。
// 随机生成线网图与费用，分别用原版函数与内核求解，逐个 TypedArray 比对字节。
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INF = 1e30;

function extract(text, re, name) {
  const m = text.match(re);
  if (!m) throw Error('无法提取 ' + name);
  return m[0];
}
const util = await readFile(path.join(root, 'js/util.js'), 'utf8');
const sim = await readFile(path.join(root, 'js/sim.js'), 'utf8');
const gen = await readFile(path.join(root, 'js/skim-kernel.js'), 'utf8');

const heapSrc = extract(util, /  function Heap\(cap\) \{[\s\S]*?\n  U\.Heap = Heap;/, 'Heap');
const Heap = new Function(heapSrc.replace('U.Heap = Heap;', '') + '\nreturn Heap;')();
const treeSrc = extract(sim, /  function metroTree\(net, cost, tAct, s, work, store, heap, tpen, r0\) \{[\s\S]*?\n  \}/, 'metroTree');
const metroTree = new Function('INF', treeSrc + '\nreturn metroTree;')(INF);
const workerSrc = gen.slice(gen.indexOf('function skimKernelWorker'), gen.indexOf('CM.SkimKernel='));
const skimKernelWorker = new Function('WebAssembly', workerSrc + '\nreturn skimKernelWorker;')(WebAssembly);
const b64 = gen.match(/const bytes='([A-Za-z0-9+/=]+)'/)[1];
const module = new WebAssembly.Module(Buffer.from(b64, 'base64'));

// 确定性伪随机，便于失败复现
let seed = 0x1a2b3c4d;
function rnd() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; }
function makeNet(nn, N, nE) {
  const from = new Int32Array(nE), eTo = new Int32Array(nE), eKm = new Float32Array(nE);
  for (let e = 0; e < nE; e++) { from[e] = Math.floor(rnd() * nn); eTo[e] = Math.floor(rnd() * nn); eKm[e] = Math.round(rnd() * 1000) / 1000; }
  const counts = new Int32Array(nn + 1);
  for (let e = 0; e < nE; e++) counts[from[e] + 1]++;
  for (let u = 0; u < nn; u++) counts[u + 1] += counts[u];
  const outStart = counts.slice(), outEdge = new Int32Array(nE), cursor = counts.slice(0, nn);
  for (let e = 0; e < nE; e++) outEdge[cursor[from[e]]++] = e;
  const exits = new Int32Array(N);
  for (let t = 0; t < N; t++) exits[t] = Math.floor(rnd() * nn);
  const cost = new Float32Array(nE), tAct = new Float32Array(nE);
  for (let e = 0; e < nE; e++) { cost[e] = rnd() < 0.04 ? INF : Math.round(rnd() * 5000) / 1000; tAct[e] = Math.round(rnd() * 3000) / 1000; }
  return { N, nNodes: nn, nE, outStart, outEdge, eTo, eKm, exits, cost, tAct };
}
function jsSolve(net, s0, s1, tpen) {
  const N = net.N, nn = net.nNodes, n = s1 - s0, P16 = nn < 65535 && net.nE < 65535 ? Uint16Array : Int32Array;
  const store = { gt: new Float32Array(n * N), tm: new Float32Array(n * N), km: new Float32Array(n * N), dq: new P16(n * nn), order: new P16(n * nn), nOrd: new Int32Array(n) };
  const work = { dist: new Float64Array(nn), dtm: new Float32Array(nn), dkm: new Float32Array(nn) };
  const heap = new Heap(1024);
  for (let s = s0; s < s1; s++) metroTree(net, net.cost, net.tAct, s, work, store, heap, tpen, s0);
  return store;
}
function bytes(a) { return Buffer.from(a.buffer, a.byteOffset, a.byteLength); }
function compare(name, a, b) {
  if (a.length !== b.length) throw Error(name + ' 长度不一致');
  const x = bytes(a), y = bytes(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) throw Error(name + ' 第 ' + i + ' 字节不一致（' + x[i] + ' vs ' + y[i] + '）');
}
let cases = 0;
for (const [nn, N, nE, s0, s1, tpen] of [
  [4, 2, 4, 0, 2, 0.25], [12, 5, 20, 0, 5, 3.5], [40, 12, 90, 3, 12, 0],
  [80, 20, 160, 0, 20, 7.25], [150, 30, 300, 5, 25, 1.75], [300, 48, 600, 0, 48, 0.5],
]) {
  const net = makeNet(nn, N, nE);
  const a = jsSolve(net, s0, s1, tpen);
  const k = skimKernelWorker(module, net).solve(s0, s1, net.cost, net.tAct, tpen);
  for (const key of ['gt', 'tm', 'km', 'dq', 'order', 'nOrd']) compare('case ' + cases + ' ' + key, a[key], k[key]);
  cases++;
}
console.log('PASS Rust/WASM 地铁最短路内核与 JS metroTree 逐位一致（' + cases + ' 组随机线网）');
