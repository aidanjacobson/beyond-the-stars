/* Movie DNA: the glyph, the anatomy scene, and the free explorer. */
BTS.dna = (function () {
  const B = BTS;
  const AXES = [
    ["Stars", "Letterboxd average rating"], ["Agreement", "how tightly MovieLens raters cluster"], ["Reach", "how many MovieLens ratings it drew"],
    ["Box office", "worldwide revenue (open dot = no data)"], ["Return", "revenue divided by budget (open dot = no data)"], ["Warmth", "positive minus negative emotion in reviews"],
  ];
  const R0 = 58, IN0 = 12, INSPAN = 42, MAXL = 38;
  const col = (e) => `var(--${B.emoGroup[e] || "mute"})`;
  const pt = (r, k) => { const a = (k * 60) * Math.PI / 180; return [r * Math.sin(a), -r * Math.cos(a)]; };

  function glyphSVG(f, o = {}) {
    const arc = d3.arc(), parts = [];
    parts.push(`<circle r="${R0}" fill="none" stroke="var(--grid)"/><circle r="${IN0 + INSPAN * 0.5}" fill="none" stroke="var(--grid)" stroke-dasharray="2 3"/>`);
    f.emo.forEach((e, i) => {
      const L = MAXL * Math.sqrt(Math.min(1, e / 0.35)) + 1.5;
      const d = arc({ innerRadius: R0 + 3, outerRadius: R0 + 3 + L, startAngle: (i * 30 + 3) * Math.PI / 180, endAngle: (i * 30 + 27) * Math.PI / 180, cornerRadius: 2.5 });
      parts.push(`<path class="petal" data-emo="${B.EMO[i]}" data-pct="${(e * 100).toFixed(0)}" d="${d}" fill="${col(B.EMO[i])}" fill-opacity=".85"/>`);
    });
    const pts = f.pr.map((p, k) => pt(IN0 + INSPAN * (p == null ? 0 : p), k));
    for (let k = 0; k < 6; k++) parts.push(`<line x1="0" y1="0" x2="${pt(R0, k)[0]}" y2="${pt(R0, k)[1]}" stroke="var(--grid)"/>`);
    parts.push(`<polygon points="${pts.map((p) => p.join(",")).join(" ")}" fill="var(--blue)" fill-opacity=".24" stroke="var(--blue)" stroke-width="1.8" stroke-linejoin="round"/>`);
    f.pr.forEach((p, k) => parts.push(p == null
      ? `<circle cx="${pts[k][0]}" cy="${pts[k][1]}" r="3.2" fill="var(--bg)" stroke="var(--mute)" stroke-width="1.3"/>`
      : `<circle cx="${pts[k][0]}" cy="${pts[k][1]}" r="2.8" fill="var(--blue)"/>`));
    if (o.numbers) for (let k = 0; k < 6; k++) {
      const [x, y] = pt(122, k), anchor = Math.abs(x) < 8 ? "middle" : x < 0 ? "end" : "start";
      parts.push(`<text x="${x}" y="${y + 4.5}" text-anchor="${anchor}" font-size="13" font-weight="700" fill="var(--ink2)" class="dna-axis">${AXES[k][0]}</text>`);
    }
    // labelled glyphs get a wider viewBox so every axis label sits inside the SVG box, never over neighbouring text
    const vb = o.numbers ? "-190 -150 380 300" : "-104 -104 208 208";
    return `<svg class="glyph" viewBox="${vb}" role="img" aria-label="Movie DNA glyph for ${f.t}">${parts.join("")}</svg>`;
  }
  const legendHTML = () => `<div class="legend"><span><i class="k" style="background:var(--blue)"></i>positive: admiration, love, joy, excitement, amusement</span><span><i class="k" style="background:var(--aqua)"></i>curiosity, surprise</span><span><i class="k" style="background:var(--violet)"></i>sadness, fear</span><span><i class="k" style="background:var(--orange)"></i>disappointment, annoyance, anger</span></div>`;

  // ---------- anatomy scene (inside the sticky stage)
  B.views.register("dna", {
    build(el) {
      const picks = B.stats.same_stars.map((p) => ({ ...p, f: B.byId.get(p.id) }));
      const hero = picks.find((p) => p.f.tm) || picks[0];
      el.innerHTML = `<p class="vtitle">Movie DNA: one shape per film</p>
        <div class="anat"><div class="anat-glyph">${glyphSVG(hero.f, { numbers: true })}<div class="anat-cap"><b>${hero.f.t}</b> (${hero.f.y})<br><small>${hero.f.r.toFixed(2)} stars</small></div></div>
          <div><ol class="axes">${AXES.map((a, i) => `<li><b>${a[0]}</b> ${a[1]}</li>`).join("")}</ol>
          <p class="anat-note"><b>Inner polygon:</b> six percentile ranks among our ${B.fmt.n(B.films.length)} films (outer ring = highest, dashed ring = median). <b>Petals:</b> the 12 emotions in the film's reviews; longer = stronger.</p></div></div>
        <p class="vtitle" style="margin-top:14px">Six well-known films, all about 4 stars</p>
        <div class="six">${picks.map((p) => `<div class="six-card">${glyphSVG(p.f)}<div class="t">${p.f.t}</div><div class="s">${p.f.r.toFixed(2)} stars &middot; leans <b>${p.e}</b></div></div>`).join("")}</div>${legendHTML()}`;
    },
    render() {},
  });

  // ---------- explorer (normal page section)
  const S = { target: 4.0, genre: "", decade: "", q: "", mode: "diverse", sel: [] };
  const vec = (f) => f.pr.map((p) => (p == null ? 0.5 : p)).concat(f.emo.map((e) => Math.min(1, e / 0.35)));
  const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return s; };
  function diverse(pool, n) {
    if (pool.length <= n) return pool;
    const V = pool.map(vec), chosen = [pool.map((f, i) => [f.ml.n, i]).sort((a, b) => b[0] - a[0])[0][1]];
    const dmin = V.map((v) => dist(v, V[chosen[0]]));
    while (chosen.length < n) { let bi = -1, bv = -1; dmin.forEach((d, i) => { if (d > bv && !chosen.includes(i)) { bv = d; bi = i; } }); chosen.push(bi); V.forEach((v, i) => { dmin[i] = Math.min(dmin[i], dist(v, V[bi])); }); }
    return chosen.map((i) => pool[i]);
  }
  function pool() {
    const q = S.q.trim().toLowerCase();
    return B.films.filter((f) => (q ? f.t.toLowerCase().includes(q) : Math.abs(f.r - S.target) <= 0.15) && (!S.genre || f.g.includes(S.genre)) && (!S.decade || Math.floor(f.y / 10) * 10 === +S.decade));
  }
  function renderGrid() {
    const p = pool(), shown = S.mode === "diverse" ? diverse(p, 18) : d3.shuffle(p.slice()).slice(0, 18);
    document.getElementById("dna-count").textContent = `${B.fmt.n(p.length)} films match; showing ${shown.length}${S.mode === "diverse" ? " with the most different shapes" : " at random"}`;
    const grid = document.getElementById("dna-grid");
    grid.innerHTML = shown.length ? shown.map((f) => `<button class="dna-card" data-id="${f.id}" aria-pressed="${S.sel.includes(f.id)}">${glyphSVG(f)}<div class="t">${f.t}</div><div class="s">${f.y} &middot; ${f.r.toFixed(2)} stars</div></button>`).join("") : `<p class="empty">No films match these filters. Widen the star range or clear a filter.</p>`;
    grid.querySelectorAll(".dna-card").forEach((b) => { const id = +b.dataset.id; b.addEventListener("click", () => toggle(id)); const f = B.byId.get(id);
      b.addEventListener("pointermove", (e) => { if (!e.target.closest(".petal")) B.tip.show(B.filmTip(f), e.clientX, e.clientY); }); b.addEventListener("pointerleave", () => B.tip.hide()); });
  }
  function toggle(id) { const i = S.sel.indexOf(id); if (i >= 0) S.sel.splice(i, 1); else { S.sel.push(id); if (S.sel.length > 2) S.sel.shift(); } renderGrid(); renderCompare(); }
  function renderCompare() {
    const el = document.getElementById("dna-compare");
    if (!S.sel.length) { el.innerHTML = `<p class="empty">Click up to two films to compare their DNA side by side.</p>`; return; }
    el.innerHTML = S.sel.map((id) => { const f = B.byId.get(id), q = f.q[0];
      return `<div class="cmp">${glyphSVG(f, { numbers: true }).replace('class="glyph"', 'class="glyph"')}<div><h4>${f.t} <span style="font-weight:400">(${f.y})</span></h4><div class="meta">${f.g.slice(0, 3).join(" · ")}${f.d ? " · dir. " + f.d.split("|")[0] : ""}</div>
        <div class="stats">Letterboxd <b>${f.r.toFixed(2)}</b> stars<br>MovieLens <b>${f.ml.m.toFixed(2)}</b> ± ${f.ml.s.toFixed(2)} (${B.fmt.n(f.ml.n)} ratings)<br>${f.tm ? `Budget <b>${B.fmt.money(f.tm.b)}</b> → revenue <b>${B.fmt.money(f.tm.rv)}</b><br>` : "Budget and revenue: not available<br>"}Review mood leans <b>${f.top || "n/a"}</b> (${f.nr} reviews read)</div>
        <div style="font-size:12px;color:var(--ink2);margin-top:6px">MovieLens rating distribution: share of ratings at each star level</div>${B.histSVG(f.ml.h, "var(--blue)", 150, 36)}<div style="display:flex;justify-content:space-between;width:150px;font-size:11px;color:var(--mute)"><span>1★</span><span>3★</span><span>5★</span></div>${q ? `<blockquote>&ldquo;${q.t}&rdquo;</blockquote>` : ""}</div></div>`; }).join("");
  }
  // petals: show an HTML tooltip (B.tip) instead of the browser's native <title> bubble
  let onPetal = false;
  function petalTip(e) {
    const p = e.target.closest ? e.target.closest(".petal") : null;
    if (p) {
      onPetal = true;
      B.tip.show(`<h5>${B.titleCase(p.dataset.emo)}</h5><div class="row"><span>Share of Review Emotion</span><b>${p.dataset.pct}%</b></div>`, e.clientX, e.clientY);
    } else if (onPetal) { onPetal = false; B.tip.hide(); }
  }
  function init() {
    document.addEventListener("pointermove", petalTip);
    const el = document.getElementById("explorer-root");
    const genres = d3.rollup(B.films.flatMap((f) => f.g), (v) => v.length, (g) => g), gl = [...genres].sort((a, b) => b[1] - a[1]).slice(0, 14).map((d) => d[0]);
    const decs = [...new Set(B.films.map((f) => Math.floor(f.y / 10) * 10))].sort();
    el.innerHTML = `<div class="controls">
      <div class="ctl"><label for="c-stars">Stars near</label><input id="c-stars" type="range" min="1.6" max="4.6" step="0.05" value="${S.target}"><output id="o-stars">${S.target.toFixed(2)}</output></div>
      <div class="ctl"><label for="c-genre">Genre</label><select id="c-genre"><option value="">Any</option>${gl.map((g) => `<option>${g}</option>`).join("")}</select></div>
      <div class="ctl"><label for="c-dec">Decade</label><select id="c-dec"><option value="">Any</option>${decs.map((d) => `<option>${d}</option>`).join("")}</select></div>
      <div class="ctl"><label for="c-q">Find a film</label><input id="c-q" type="search" placeholder="e.g. Jaws"></div>
      <div class="ctl"><label>Show</label><span role="group"><button class="chip" data-m="diverse" aria-pressed="true">most different</button> <button class="chip" data-m="random" aria-pressed="false">random</button></span></div></div>
      <p id="dna-count" class="lede" style="font-size:14px;margin:6px 0"></p>${legendHTML()}<div id="dna-grid" class="dna-grid" aria-live="polite"></div><h3 style="margin-top:36px">Compare</h3><div id="dna-compare" class="compare"></div>`;
    const $ = (id) => document.getElementById(id);
    $("c-stars").addEventListener("input", (e) => { S.target = +e.target.value; $("o-stars").textContent = S.target.toFixed(2); renderGrid(); });
    $("c-genre").addEventListener("change", (e) => { S.genre = e.target.value; renderGrid(); });
    $("c-dec").addEventListener("change", (e) => { S.decade = e.target.value; renderGrid(); });
    $("c-q").addEventListener("input", (e) => { S.q = e.target.value; renderGrid(); });
    el.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => { S.mode = b.dataset.m; el.querySelectorAll("[data-m]").forEach((x) => x.setAttribute("aria-pressed", x === b)); renderGrid(); }));
    S.sel = B.stats.same_stars.slice(0, 2).map((p) => p.id);
    renderGrid(); renderCompare();
  }
  return { glyphSVG, init };
})();
