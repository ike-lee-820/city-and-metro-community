// Copied into each skim worker; only standard worker globals are used.
// 与 metroTree 逐位等价，仅在 WebAssembly.Module 可用时替换 JS 最短路循环。
function skimKernelWorker(module, net) {
  const e = new WebAssembly.Instance(module, {}).exports;
  const N = net.N, nn = net.nNodes, nE = net.nE, na = net.outEdge.length;
  const wide = !(nn < 65535 && nE < 65535), P16 = wide ? Int32Array : Uint16Array;
  const fixed = ['outStart', 'outEdge', 'eTo', 'eKm', 'exits'];
  const fixedTypes = fixed.map(k => net[k].constructor);
  const lens = fixed.map(k => net[k].length).concat([nE, nE, 0, 0, 0, 0, 0, 0]);
  let rows = 0, s0 = -1, views = null;
  function configure(a, b) {
    s0 = a; rows = b - a;
    if (!e.init(N, nn, nE, na, rows, s0, wide ? 1 : 0)) throw Error('Skim kernel capacity');
    lens[7] = lens[8] = lens[9] = rows * N;
    lens[10] = lens[11] = rows * nn; lens[12] = rows;
    const types = fixedTypes.concat([Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, P16, P16, Int32Array]);
    views = types.map((T, i) => new T(e.memory.buffer, e.ptr(i), lens[i]));
    for (let i = 0; i < fixed.length; i++) views[i].set(net[fixed[i]]);
  }
  return {
    solve(a, b, cost, tAct, tpen) {
      if (a !== s0 || b - a !== rows) configure(a, b);
      views[5].set(cost); views[6].set(tAct); e.set_tpen(tpen);
      if (!e.solve()) throw Error('Skim kernel input');
      return {
        gt: views[7].slice(), tm: views[8].slice(), km: views[9].slice(),
        dq: views[10].slice(), order: views[11].slice(), nOrd: views[12].slice()
      };
    }
  };
}
