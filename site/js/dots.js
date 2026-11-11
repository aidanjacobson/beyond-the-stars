/* The persistent dot field: one dot per film, tweened between layouts as the reader scrolls. */
BTS.dots = (function () {
  const B = BTS, stage = document.getElementById("stage"), canvas = document.getElementById("dots"), ctx = canvas.getContext("2d");
  const overlay = d3.select("#overlay");
  overlay.append("g").attr("class", "layer axes"); overlay.append("g").attr("class", "layer extras"); overlay.append("g").attr("class", "layer labels");
  const dots = B.films.map((f) => ({ f, x: 0, y: 0, r: 2.4, a: 0, c: "#888", visible: true }));
  const byId = new Map(dots.map((d) => [d.f.id, d]));
  let W = 0, H = 0, dpr = 1, box = { x0: 0, x1: 0, y0: 0, y1: 0 }, cur = null, timer = null, quad = null, hoverDot = null, hidden = false, swarmCache = {};

  function resize() {
    W = stage.clientWidth; H = stage.clientHeight; dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    overlay.attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H);
    const wide = W >= 960;
    box = wide ? { x0: 440 + 62, x1: W - 44, y0: 54, y1: H - 124 } : { x0: 58, x1: W - 18, y0: 40, y1: Math.round(H * 0.46) };
    swarmCache = {};
    document.documentElement.style.setProperty("--left", (wide ? 450 : 0) + "px");
    if (cur) go(cur.name, { ...cur.opts, instant: true });
  }

  const baseR = () => Math.max(2.1, Math.min(3.3, W / 480));

  // ---------- layouts: each returns target per dot + axis spec
  function layoutStrip() {
    const x = d3.scaleLinear([1.2, 4.8], [box.x0, box.x1]);
    const key = `${box.x0}|${box.x1}|${box.y0}|${box.y1}`;
    if (!swarmCache[key]) {
      const r = baseR();
      const nodes = dots.map((d) => ({ id: d.f.id, x: x(d.f.r), y: (box.y0 + box.y1) / 2 + (Math.random() - .5) }));
      const sim = d3.forceSimulation(nodes).force("x", d3.forceX((n) => x(byId.get(n.id).f.r)).strength(1))
        .force("y", d3.forceY((box.y0 + box.y1) / 2).strength(0.045)).force("c", d3.forceCollide(r + 0.35)).stop();
      for (let i = 0; i < 140; i++) sim.tick();
      swarmCache[key] = new Map(nodes.map((n) => [n.id, [n.x, n.y]]));
    }
    const m = swarmCache[key];
    const maxY = d3.max([...m.values()], (v) => v[1]) + baseR() + 10;
    return { x, axisY: maxY, pos: (f) => m.get(f.id), xa: { label: "Letterboxd average rating (stars)", ticks: 7, fmt: (v) => v.toFixed(1) } };
  }
  function layoutLandscape() {
    const x = d3.scaleLinear([1917, 2002], [box.x0, box.x1]), y = d3.scaleLinear([1, 5], [box.y1, box.y0]);
    const jit = (id) => (((id * 2654435761) >>> 0) % 1000 / 1000 - 0.5) * 0.85;
    return { x, y, pos: (f) => [x(f.y + jit(f.id)), y(f.r)],
      xa: { label: "Release year", ticks: 8, fmt: d3.format("d") }, ya: { label: "Letterboxd rating (stars)", ticks: 4, fmt: (v) => v.toFixed(0) } };
  }
  function layoutAgree() {
    const x = d3.scaleLinear([1.2, 4.8], [box.x0, box.x1]), y = d3.scaleLinear([0.55, 1.55], [box.y1, box.y0]);
    return { x, y, pos: (f) => [x(f.ml.m), y(f.ml.s)],
      xa: { label: "MovieLens average rating (1–5)", ticks: 7, fmt: (v) => v.toFixed(1) }, ya: { label: "Disagreement: spread of individual ratings →", ticks: 5, fmt: (v) => v.toFixed(1) } };
  }
  function layoutMoney() {
    const x = d3.scaleLog([1e4, 4e8], [box.x0, box.x1]), y = d3.scaleLog([1e4, 3e9], [box.y1, box.y0]);
    const rr = d3.scaleSqrt([0, 110], [2.2, 10]);
    return { x, y, money: true, rad: (f) => (f.tm ? rr(f.tm.pop || 0) : 2), pos: (f) => (f.tm ? [x(f.tm.b), y(f.tm.rv)] : null),
      xa: { label: "Budget (log scale)", ticks: 5, values: [1e4, 1e5, 1e6, 1e7, 1e8], fmt: (v) => B.fmt.money(v) }, ya: { label: "Worldwide revenue (log scale)", ticks: 5, values: [1e4, 1e5, 1e6, 1e7, 1e8, 1e9], fmt: (v) => B.fmt.money(v) } };
  }
  function layoutValence() {
    const x = d3.scaleLinear([1.2, 4.8], [box.x0, box.x1]), y = d3.scaleLinear([-1, 1.1], [box.y1, box.y0]);
    return { x, y, pos: (f) => [x(f.r), y(f.v)],
      xa: { label: "Letterboxd average rating (stars)", ticks: 7, fmt: (v) => v.toFixed(1) }, ya: { label: "Review mood: positive minus negative emotion", ticks: 6, fmt: (v) => v.toFixed(1) } };
  }
  const LAYOUTS = { strip: layoutStrip, landscape: layoutLandscape, agree: layoutAgree, money: layoutMoney, valence: layoutValence };

  // ---------- go: compute targets, tween, then draw overlay
  function go(name, opts = {}) {
    const t = B.theme(), L = LAYOUTS[name]();
    const hl = new Map((opts.hl || []).map((h) => [h.id, h]));
    const dim = hl.size > 0 || opts.dim;
    const seq = d3.scaleLinear([2, 4.5], [0, 1]).clamp(true);
    const interp = d3.interpolateRgb(t.seq0, t.seq1);
    const parkY = box.y1 + 88, r0 = baseR();
    cur = { name, opts: { ...opts }, L };
    for (const d of dots) {
      d.x0 = d.x; d.y0 = d.y; d.r0 = d.r; d.a0 = d.a; d.c0 = d.c;
      let p = L.pos(d.f), parked = false;
      if (!p) { parked = true; p = [box.x0 + ((d.f.id * 9301 + 49297) % 233280) / 233280 * (box.x1 - box.x0), parkY + (((d.f.id * 7) % 31) - 15) * 0.45]; }
      d.tx = p[0]; d.ty = p[1];
      d.tr = L.rad && !parked ? L.rad(d.f) : r0;
      const h = hl.get(d.f.id);
      d.tc = h ? t[h.color || "orange"] : L.money && !parked ? interp(seq(d.f.r)) : t.dot;
      d.ta = h ? 1 : parked ? 0.35 : dim ? (opts.dimAlpha ?? 0.3) : 0.82;
      if (h) d.tr = Math.max(d.tr, r0 * 2.1);
      d.hl = !!h; d.parked = parked;
    }
    if (timer) timer.stop();
    drawOverlay(L, opts, t, false);
    const dur = opts.instant || B.reduced ? 0 : (opts.dur ?? 950);
    const start = performance.now();
    const tick = () => {
      const e = dur ? d3.easeCubicInOut(Math.min(1, (performance.now() - start) / dur)) : 1;
      for (const d of dots) { d.x = d.x0 + (d.tx - d.x0) * e; d.y = d.y0 + (d.ty - d.y0) * e; d.r = d.r0 + (d.tr - d.r0) * e; d.a = d.a0 + (d.ta - d.a0) * e; d.c = e < 1 ? d3.interpolateRgb(d.c0, d.tc)(e) : d.tc; }
      draw();
      if (e >= 1) { if (timer) timer.stop(); quad = d3.quadtree().x((d) => d.x).y((d) => d.y).addAll(dots.filter((d) => d.a > 0.5 || d.hl)); drawOverlay(L, opts, t, true); }
    };
    timer = d3.timer(tick);
    if (!dur) { timer.stop(); tick(); }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    if (hidden) return;
    for (const d of dots) { if (d.hl) continue; ctx.globalAlpha = d.a; ctx.fillStyle = d.c; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.2832); ctx.fill(); }
    const t = B.theme();
    for (const d of dots) { if (!d.hl) continue; ctx.globalAlpha = 1; ctx.fillStyle = d.c; ctx.strokeStyle = t.bg; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.2832); ctx.fill(); ctx.stroke(); }
    if (hoverDot) { ctx.globalAlpha = 1; ctx.strokeStyle = t.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(hoverDot.x, hoverDot.y, hoverDot.r + 2.5, 0, 6.2832); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }

  // ---------- overlay: axes now, labels/extras once the dots have landed
  function drawOverlay(L, opts, t, landed) {
    const gA = overlay.select("g.axes"), gE = overlay.select("g.extras"), gL = overlay.select("g.labels");
    if (!landed) {
      gA.selectAll("*").remove(); gE.selectAll("*").remove(); gL.selectAll("*").remove();
      if (L.xa) {
        const ax = gA.append("g").attr("class", "axis").attr("transform", `translate(0,${(L.axisY ?? box.y1) + 10})`);
        const xAxis = d3.axisBottom(L.x).ticks(L.xa.ticks).tickFormat(L.xa.fmt).tickSize(0).tickPadding(6); if (L.xa.values) xAxis.tickValues(L.xa.values); ax.call(xAxis); ax.select(".domain").remove();
        if (L.y) gA.append("g").attr("class", "axis").selectAll("line.v").data(L.xa.values || L.x.ticks(L.xa.ticks)).join("line").attr("class", "gridline").attr("x1", (v) => L.x(v)).attr("x2", (v) => L.x(v)).attr("y1", box.y0).attr("y2", box.y1 + 10);
        gA.append("text").attr("class", "axlabel").attr("x", (box.x0 + box.x1) / 2).attr("y", (L.axisY ?? box.y1) + 44).attr("text-anchor", "middle").text(L.xa.label);
      }
      if (L.ya) {
        const ay = gA.append("g").attr("class", "axis").attr("transform", `translate(${box.x0 - 10},0)`);
        const yAxis = d3.axisLeft(L.y).ticks(L.ya.ticks).tickFormat(L.ya.fmt).tickSize(0).tickPadding(4); if (L.ya.values) yAxis.tickValues(L.ya.values); ay.call(yAxis); ay.select(".domain").remove();
        gA.append("g").selectAll("line").data(L.ya.values || L.y.ticks(L.ya.ticks)).join("line").attr("class", "gridline").attr("x1", box.x0 - 10).attr("x2", box.x1).attr("y1", (v) => L.y(v)).attr("y2", (v) => L.y(v));
        gA.append("text").attr("class", "axlabel").attr("transform", `translate(${box.x0 - 46},${(box.y0 + box.y1) / 2}) rotate(-90)`).attr("text-anchor", "middle").text(L.ya.label);
      }
      gA.style("opacity", 0).transition().duration(B.reduced ? 0 : 600).style("opacity", 1);
      return;
    }
    // landed: extras (lines, bands) then film labels
    if (opts.extras) opts.extras(gE, L, box, t);
    const bounds = { x0: box.x0 - 6, x1: W - 10, y0: box.y0 - 12, y1: box.y1 + 20 };
    const items = (opts.hl || []).filter((h) => h.label !== false).map((h) => { const d = byId.get(h.id); return { x: d.x, y: d.y, text: h.text || d.f.t, color: h.color }; });
    const placed = B.placeLabels(items, bounds);
    gL.selectAll("g.l").data(placed).join("g").attr("class", "l").style("opacity", 0)
      .call((g) => { g.append("line").attr("class", "leader").attr("x1", (p) => p.x).attr("y1", (p) => p.y).attr("x2", (p) => p.lx).attr("y2", (p) => p.ly - 4);
        g.append("text").attr("class", "lbl").attr("x", (p) => p.lx).attr("y", (p) => p.ly).attr("text-anchor", (p) => p.anchor).text((p) => p.text); })
      .transition().duration(B.reduced ? 0 : 400).style("opacity", 1);
    gE.style("opacity", 0).transition().duration(B.reduced ? 0 : 500).style("opacity", 1);
    if (L.money) {
      const n = dots.filter((d) => d.parked).length;
      gE.append("text").attr("class", "anno").attr("x", box.x0).attr("y", box.y1 + 70).text(W >= 960 ? `${B.fmt.n(n)} films with no usable budget or revenue rest here, out of play` : `${B.fmt.n(n)} films without money data`);
    }
  }

  // ---------- hover
  stage.addEventListener("pointermove", (e) => {
    if (hidden || !quad || stage.classList.contains("view-on")) return;
    const r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const d = quad.find(x, y, 14);
    if (d !== hoverDot) { hoverDot = d || null; draw(); }
    if (d) B.tip.show(B.filmTip(d.f), e.clientX, e.clientY); else B.tip.hide();
  });
  stage.addEventListener("pointerleave", () => { hoverDot = null; B.tip.hide(); draw(); });

  return {
    init: resize, resize, go, get box() { return box; }, get size() { return [W, H]; }, dot: (id) => byId.get(id), redraw: draw,
    setHidden(h) { hidden = h; draw(); },
    get current() { return cur; },
  };
})();
