/* Full-stage views that replace the dot field for a scene: genre matrix, network, word cloud, genre x emotion, likes. */
BTS.views = (function () {
  const B = BTS, host = document.getElementById("views"), stage = document.getElementById("stage");
  const registry = {}; let current = null;

  function register(name, def) {
    const el = document.createElement("div"); el.className = "view"; el.id = "view-" + name; host.appendChild(el);
    registry[name] = { el, def, built: false };
  }
  function show(name) {
    if (current && current !== name) { registry[current].el.classList.remove("on"); registry[current].def.stop && registry[current].def.stop(); }
    current = name; const v = registry[name];
    stage.classList.add("view-on"); B.dots.setHidden(true);
    v.el.classList.add("on");
    if (!v.built) { v.def.build(v.el); v.built = true; }
    requestAnimationFrame(() => v.def.render(v.el));
  }
  function hide() {
    if (!current) return;
    registry[current].el.classList.remove("on"); registry[current].def.stop && registry[current].def.stop();
    current = null; stage.classList.remove("view-on"); B.dots.setHidden(false);
  }
  function rerender() { if (current) registry[current].def.render(registry[current].el); }
  const sizeOf = (svg) => { const r = svg.node().getBoundingClientRect(); return { w: Math.max(200, r.width), h: Math.max(160, r.height) }; };
  const divColor = (t, lo, hi, mid) => { const a = d3.interpolateRgb(t.orange, mid), b = d3.interpolateRgb(mid, t.blue); return (v) => (v < 0 ? a(1 + Math.max(-1, v / lo)) : b(Math.min(1, v / hi))); };
  const neutral = (t) => d3.interpolateRgb(t.bg, t.mute)(0.22);

  // ================= genre matrix
  register("genre", {
    build(el) { el.innerHTML = `<p class="vtitle">Mean Letterboxd rating of films tagged with both genres &middot; all ${B.fmt.n(94797)} rated films</p><svg role="img" aria-label="Triangular heatmap of mean rating for every pair of the 16 most common genres"></svg>`; },
    render(el) {
      const t = B.theme(), svg = d3.select(el).select("svg"), { w, h } = sizeOf(svg); svg.selectAll("*").remove(); svg.attr("viewBox", `0 0 ${w} ${h}`);
      const G = window.GENRE_MATRIX, gs = G.genres, n = gs.length, m = { l: 104, t: 6, r: 60, b: 96 };
      const cell = Math.min((w - m.l - m.r) / n, (h - m.t - m.b) / n);
      const color = divColor(t, 0.6, 0.6, neutral(t)), mu = G.overall_mean;
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      gs.forEach((name, i) => {
        g.append("text").attr("x", -8).attr("y", i * cell + cell / 2 + 4).attr("text-anchor", "end").attr("font-size", 12).text(name);
        g.append("text").attr("transform", `translate(${i * cell + cell / 2 + 4},${n * cell + 8}) rotate(60)`).attr("font-size", 12).text(name);
      });
      const idx = new Map(gs.map((x, i) => [x, i]));
      g.selectAll("rect.c").data(G.cells.filter((c) => idx.get(c.a) >= idx.get(c.b))).join("rect").attr("class", "c")
        .attr("x", (c) => idx.get(c.b) * cell + 1).attr("y", (c) => idx.get(c.a) * cell + 1).attr("width", cell - 2).attr("height", cell - 2).attr("rx", 3)
        .attr("fill", (c) => color(c.mean - mu)).style("cursor", "default")
        .on("pointermove", (e, c) => B.tip.show(`<h5>${c.a}${c.a === c.b ? "" : " + " + c.b}</h5><div class="row"><span>mean rating</span><b>${c.mean.toFixed(2)}</b></div><div class="row"><span>films</span><b>${B.fmt.n(c.n)}</b></div><div class="row"><span>vs all films (${mu.toFixed(2)})</span><b>${(c.mean - mu >= 0 ? "+" : "") + (c.mean - mu).toFixed(2)}</b></div>`, e.clientX, e.clientY))
        .on("pointerleave", () => B.tip.hide());
      if (cell > 30) g.selectAll("text.v").data(G.cells.filter((c) => idx.get(c.a) >= idx.get(c.b))).join("text").attr("class", "v").attr("pointer-events", "none")
        .attr("x", (c) => idx.get(c.b) * cell + cell / 2).attr("y", (c) => idx.get(c.a) * cell + cell / 2 + 4).attr("text-anchor", "middle").attr("font-size", 10.5).style("fill", t.ink).text((c) => c.mean.toFixed(2));
      // legend
      const lg = svg.append("g").attr("transform", `translate(${m.l + n * cell * 0.62},${m.t + 14})`);
      lg.append("text").attr("class", "axlabel").attr("y", -6).text("vs the average film");
      [-0.5, -0.25, 0, 0.25, 0.5].forEach((v, i) => { lg.append("rect").attr("x", i * 44).attr("width", 42).attr("height", 12).attr("rx", 3).attr("fill", color(v)); lg.append("text").attr("x", i * 44 + 21).attr("y", 26).attr("text-anchor", "middle").attr("font-size", 10).text((v > 0 ? "+" : "") + v.toFixed(2)); });
    },
  });

  // ================= network
  let sim = null;
  register("network", {
    build(el) { el.innerHTML = `<p class="vtitle">People who recur in 3+ of our 3.9-star-and-up films. Drag a node; hover for films.</p><svg role="img" aria-label="Force directed network of directors and actors"></svg>
      <div class="legend"><span><i class="k" style="background:var(--orange)"></i>director</span><span><i class="k" style="background:var(--aqua)"></i>actor (top-billed)</span><span>size = number of top-rated films &middot; line = shared film</span></div>`; },
    stop() { if (sim) sim.stop(); },
    render(el) {
      const t = B.theme(), svg = d3.select(el).select("svg"), { w, h } = sizeOf(svg); svg.selectAll("*").remove(); svg.attr("viewBox", `0 0 ${w} ${h}`);
      const N = window.NETWORK, nodes = N.nodes.map((d) => ({ ...d })), links = N.links.map((d) => ({ source: d.s, target: d.t, w: d.w }));
      const rad = d3.scaleSqrt([3, d3.max(nodes, (d) => d.n)], [4, 14]), deg = new Map();
      links.forEach((l) => { deg.set(l.source, (deg.get(l.source) || 0) + 1); deg.set(l.target, (deg.get(l.target) || 0) + 1); });
      const gl = svg.append("g"), gn = svg.append("g"), gt = svg.append("g").attr("pointer-events", "none");
      const link = gl.selectAll("line").data(links).join("line").attr("stroke", t.mute).attr("stroke-opacity", 0.35).attr("stroke-width", (d) => 0.7 + d.w * 0.5);
      const node = gn.selectAll("circle").data(nodes).join("circle").attr("r", (d) => rad(d.n)).attr("fill", (d) => (d.k === "dir" ? t.orange : t.aqua)).attr("stroke", t.bg).attr("stroke-width", 1.5).style("cursor", "grab");
      const labeled = nodes.slice().sort((a, b) => b.n - a.n).slice(0, 16).map((d) => d.id);
      const text = gt.selectAll("text").data(nodes.filter((d) => labeled.includes(d.id))).join("text").attr("class", "lbl").attr("text-anchor", "middle").text((d) => d.id);
      const nb = new Map(nodes.map((d) => [d.id, new Set([d.id])])); links.forEach((l) => { nb.get(l.source).add(l.target); nb.get(l.target).add(l.source); });
      node.on("pointerenter", (e, d) => { const s = nb.get(d.id); node.attr("opacity", (o) => (s.has(o.id) ? 1 : 0.15)); link.attr("stroke-opacity", (l) => (l.source.id === d.id || l.target.id === d.id ? 0.9 : 0.05));
          B.tip.show(`<h5>${d.id}</h5><div class="sub">${d.k === "dir" ? "Director" : "Actor"} &middot; ${d.n} films rated 3.9+ &middot; avg ${d.avg}</div>${d.films.map((f) => `<div>${f}</div>`).join("")}`, e.clientX, e.clientY); })
        .on("pointermove", (e) => B.tip.show(document.getElementById("tooltip").innerHTML, e.clientX, e.clientY))
        .on("pointerleave", () => { node.attr("opacity", 1); link.attr("stroke-opacity", 0.35); B.tip.hide(); });
      sim = d3.forceSimulation(nodes).force("link", d3.forceLink(links).id((d) => d.id).distance(46).strength(0.45)).force("charge", d3.forceManyBody().strength(-110))
        .force("center", d3.forceCenter(w / 2, h / 2)).force("collide", d3.forceCollide((d) => rad(d.n) + 2)).force("x", d3.forceX(w / 2).strength(0.04)).force("y", d3.forceY(h / 2).strength(0.07));
      sim.on("tick", () => {
        nodes.forEach((d) => { d.x = Math.max(14, Math.min(w - 14, d.x)); d.y = Math.max(14, Math.min(h - 14, d.y)); });
        link.attr("x1", (d) => d.source.x).attr("y1", (d) => d.source.y).attr("x2", (d) => d.target.x).attr("y2", (d) => d.target.y);
        node.attr("cx", (d) => d.x).attr("cy", (d) => d.y); text.attr("x", (d) => d.x).attr("y", (d) => d.y - rad(d.n) - 4);
      });
      node.call(d3.drag().on("start", (e, d) => { if (!e.active) sim.alphaTarget(0.25).restart(); d.fx = d.x; d.fy = d.y; })
        .on("drag", (e, d) => { d.fx = e.x; d.fy = e.y; }).on("end", (e, d) => { if (!e.active) sim.alphaTarget(0); d.fx = null; d.fy = null; }));
    },
  });

  // ================= word cloud (own spiral layout: d3-cloud is not in core d3)
  const WC = { key: "admiration" };
  const wcTitles = { loved: "films rated 4.0+", panned: "films rated 2.5 or less" };
  // One font for measuring and drawing, so the layout's boxes match what is rendered.
  const WC_FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const measureIn = (svg) => (s, size) => {
    const t = svg.append("text").attr("font-size", size).attr("font-weight", 700).style("font-family", WC_FONT).text(s);
    const width = t.node().getComputedTextLength(); t.remove(); return width;
  };
  // Spiral placement. Each word claims a padded box (ascent + descent + padding); a word that cannot find a free spot is dropped, never overlapped.
  function layoutWords(words, w, h, measure) {
    const placed = [], out = [], cx = w / 2, cy = h / 2, maxF = Math.min(78, w / 6.5), PAD = 4;
    for (const wd of words) {
      const size = 13 + Math.pow(wd.v, 1.35) * (maxF - 13), tw = measure(wd.w, size), asc = size * 0.8, desc = size * 0.28;
      let ok = false, a = 0;
      for (let i = 0; i < 4000 && !ok; i++) {
        a += 0.3; const r = 2.1 * a, x = cx + r * Math.cos(a) * 1.7 - tw / 2, by = cy + r * Math.sin(a);
        const bx = { x0: x - PAD, x1: x + tw + PAD, y0: by - asc - PAD, y1: by + desc + PAD };
        if (bx.x0 < 0 || bx.x1 > w || bx.y0 < 0 || bx.y1 > h) continue;
        if (placed.some((p) => !(bx.x1 < p.x0 || bx.x0 > p.x1 || bx.y1 < p.y0 || bx.y0 > p.y1))) continue;
        placed.push(bx); out.push({ ...wd, size, x, y: by }); ok = true;
      }
    }
    return out;
  }
  register("words", {
    build(el) {
      const keys = ["admiration", "amusement", "annoyance", "disappointment", "sadness", "fear", "love", "anger", "loved", "panned"];
      el.innerHTML = `<p class="vtitle" id="wc-title"></p><div class="controls" role="group" aria-label="Choose an emotion or a group of films">${keys.map((k) => `<button class="chip" data-k="${k}" aria-pressed="false">${k === "loved" ? "loved films (4+)" : k === "panned" ? "panned films (≤2.5)" : k}</button>`).join("")}</div><svg role="img" aria-label="Word cloud"></svg>`;
      el.querySelectorAll(".chip").forEach((b) => b.addEventListener("click", () => { WC.key = b.dataset.k; this.render(el); }));
    },
    render(el) {
      const t = B.theme(), svg = d3.select(el).select("svg"), { w, h } = sizeOf(svg), W = window.WORDS, k = WC.key;
      el.querySelectorAll(".chip").forEach((b) => b.setAttribute("aria-pressed", b.dataset.k === k));
      const meta = W._meta, isGroup = k === "loved" || k === "panned";
      el.querySelector("#wc-title").textContent = isGroup ? `Words that set apart reviews of ${B.fmt.n(meta[k + "_films"])} ${wcTitles[k]} (log-odds, film level)` : `Words that set apart reviews where the top emotion is ${k} (log-odds, ${B.fmt.n(meta.reviews)} reviews)`;
      const color = k === "loved" ? t.blue : k === "panned" ? t.orange : B.emoColor(k);
      const words = layoutWords(W[k].slice(0, 55), w, h, measureIn(svg));
      svg.attr("viewBox", `0 0 ${w} ${h}`);
      const op = (d) => 0.55 + 0.45 * d.v, red = B.reduced;
      // keyed by word: a word shared by two emotions glides to its new spot; words that leave are removed at once (no ghosts)
      svg.selectAll("text.wc").data(words, (d) => d.w).join(
        (e) => e.append("text").attr("class", "wc").style("font-family", WC_FONT).attr("font-weight", 700).attr("x", (d) => d.x).attr("y", (d) => d.y)
          .attr("font-size", (d) => d.size).style("fill", color).attr("opacity", 0).text((d) => d.w)
          .call((s) => s.transition().duration(red ? 0 : 500).delay((d, i) => (red ? 0 : i * 8)).attr("opacity", op)),
        (u) => u.call((s) => s.transition().duration(red ? 0 : 380).ease(d3.easeSinOut)
          .attr("x", (d) => d.x).attr("y", (d) => d.y).attr("font-size", (d) => d.size).style("fill", color).attr("opacity", op)),
        (x) => x.remove());
    },
  });

  // ================= genre x emotion
  register("genreEmo", {
    build(el) { el.innerHTML = `<p class="vtitle">How much more (or less) of each emotion a genre's reviews carry than the average film</p><svg role="img" aria-label="Heatmap of emotion lift by genre"></svg>`; },
    render(el) {
      const t = B.theme(), svg = d3.select(el).select("svg"), { w, h } = sizeOf(svg); svg.selectAll("*").remove(); svg.attr("viewBox", `0 0 ${w} ${h}`);
      const D = window.GENRE_EMO, em = D.emotions, rows = D.rows.slice().sort((a, b) => a.lift.sadness - b.lift.sadness);
      const m = { l: 100, t: 4, r: 8, b: 76 }, cw = (w - m.l - m.r) / em.length, ch = Math.min(38, (h - m.t - m.b) / rows.length);
      const color = divColor(t, 0.7, 0.7, neutral(t)), g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      rows.forEach((r, i) => g.append("text").attr("x", -8).attr("y", i * ch + ch / 2 + 4).attr("text-anchor", "end").attr("font-size", 12).text(r.genre));
      em.forEach((e, j) => g.append("text").attr("transform", `translate(${j * cw + cw / 2 + 4},${rows.length * ch + 10}) rotate(45)`).attr("font-size", 12).text(e));
      const cells = rows.flatMap((r, i) => em.map((e, j) => ({ r, e, i, j, v: r.lift[e] })));
      g.selectAll("rect").data(cells).join("rect").attr("x", (d) => d.j * cw + 1).attr("y", (d) => d.i * ch + 1).attr("width", cw - 2).attr("height", ch - 2).attr("rx", 3).attr("fill", (d) => color(d.v))
        .on("pointermove", (ev, d) => B.tip.show(`<h5>${d.r.genre} &middot; ${d.e}</h5><div class="row"><span>vs average film</span><b>${d.v >= 0 ? "+" : ""}${Math.round(d.v * 100)}%</b></div><div class="row"><span>review-films</span><b>${B.fmt.n(d.r.n)}</b></div>`, ev.clientX, ev.clientY)).on("pointerleave", () => B.tip.hide());
      g.selectAll("text.v").data(cells).join("text").attr("class", "v").attr("pointer-events", "none").attr("x", (d) => d.j * cw + cw / 2).attr("y", (d) => d.i * ch + ch / 2 + 4).attr("text-anchor", "middle").attr("font-size", 10.5).style("fill", t.ink)
        .text((d) => (d.v >= 0 ? "+" : "") + Math.round(d.v * 100));
    },
  });

  // ================= likes by emotion
  register("likes", {
    build(el) { el.innerHTML = `<p class="vtitle">Median likes per review, grouped by the emotion the review expresses most</p><svg role="img" aria-label="Bar chart of median likes by emotion"></svg>`; },
    render(el) {
      const t = B.theme(), svg = d3.select(el).select("svg"), { w, h } = sizeOf(svg); svg.selectAll("*").remove(); svg.attr("viewBox", `0 0 ${w} ${h}`);
      const D = window.LIKES.slice().sort((a, b) => b.median - a.median), m = { l: 118, t: 6, r: 50, b: 30 };
      const y = d3.scaleBand(D.map((d) => d.emotion), [m.t, h - m.b]).padding(0.28), x = d3.scaleLinear([0, d3.max(D, (d) => d.median) * 1.05], [m.l, w - m.r]);
      const hi = D[0].emotion, lo = D.find((d) => d.emotion === "admiration") ? "admiration" : D[D.length - 1].emotion;
      const col = (e) => (e === hi ? t.orange : e === lo ? t.blue : t.dot);
      svg.append("g").selectAll("line").data(x.ticks(5)).join("line").attr("class", "gridline").attr("x1", (v) => x(v)).attr("x2", (v) => x(v)).attr("y1", m.t).attr("y2", h - m.b);
      svg.append("g").selectAll("rect").data(D).join("rect").attr("x", m.l).attr("y", (d) => y(d.emotion)).attr("height", y.bandwidth()).attr("width", 0).attr("rx", 4).attr("fill", (d) => col(d.emotion))
        .call((s) => s.transition().duration(B.reduced ? 0 : 700).delay((d, i) => (B.reduced ? 0 : i * 70)).attr("width", (d) => x(d.median) - m.l))
        .on("pointermove", (e, d) => B.tip.show(`<h5>${d.emotion}</h5><div class="row"><span>median likes</span><b>${d.median}</b></div><div class="row"><span>mean likes</span><b>${d.mean}</b></div><div class="row"><span>reviews</span><b>${B.fmt.n(d.n)}</b></div>`, e.clientX, e.clientY)).on("pointerleave", () => B.tip.hide());
      svg.append("g").selectAll("text.n").data(D).join("text").attr("x", m.l - 8).attr("y", (d) => y(d.emotion) + y.bandwidth() / 2 + 4).attr("text-anchor", "end").attr("font-size", 12).text((d) => d.emotion);
      svg.append("g").selectAll("text.v").data(D).join("text").attr("x", (d) => x(d.median) + 6).attr("y", (d) => y(d.emotion) + y.bandwidth() / 2 + 4).attr("font-size", 11.5).style("fill", t.ink).text((d) => d.median);
      svg.append("text").attr("class", "axlabel").attr("x", (m.l + w - m.r) / 2).attr("y", h - 6).attr("text-anchor", "middle").text("median likes per review");
    },
  });

  return { register, show, hide, rerender, sizeOf };
})();
