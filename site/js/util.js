/* Shared helpers: theme tokens, formatting, lookups, tooltip. Everything hangs off window.BTS. */
window.BTS = (function () {
  const B = {};
  const root = document.documentElement;
  const css = (n) => getComputedStyle(root).getPropertyValue(n).trim();
  B.theme = () => ({
    bg: css("--bg"), ink: css("--ink"), ink2: css("--ink2"), mute: css("--mute"), grid: css("--grid"),
    blue: css("--blue"), orange: css("--orange"), aqua: css("--aqua"), yellow: css("--yellow"),
    magenta: css("--magenta"), violet: css("--violet"), red: css("--red"), dot: css("--dot"),
    seq0: css("--seq0"), seq1: css("--seq1"),
  });
  B.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches || /[?&]still/.test(location.search);
  B.films = window.FILMS;
  B.byId = new Map(B.films.map((f) => [f.id, f]));
  B.stats = window.STATS;
  B.EMO = window.EMOTIONS;

  // emotion groups (4 hues, never 12): positive / curious / dark / angry
  B.emoGroup = {
    admiration: "blue", love: "blue", joy: "blue", excitement: "blue", amusement: "blue",
    curiosity: "aqua", surprise: "aqua", sadness: "violet", fear: "violet",
    disappointment: "orange", annoyance: "orange", anger: "orange",
  };
  B.emoColor = (e) => B.theme()[B.emoGroup[e] || "mute"];

  const f = {};
  f.money = (v) => (v >= 1e9 ? "$" + (v / 1e9).toFixed(1) + "B" : v >= 1e6 ? "$" + Math.round(v / 1e6) + "M" : "$" + Math.round(v / 1e3) + "K");
  f.n = d3.format(",");
  f.pct = (v) => Math.round(v * 100) + "%";
  f.r2 = (v) => v.toFixed(2);
  B.fmt = f;

  B.corr = (xs, ys) => {
    const n = xs.length, mx = d3.mean(xs), my = d3.mean(ys);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { const a = xs[i] - mx, b = ys[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
    return sxy / Math.sqrt(sxx * syy);
  };

  // ---- tooltip
  const tip = document.getElementById("tooltip");
  B.tip = {
    show(html, x, y) {
      tip.innerHTML = html; tip.classList.add("on");
      const w = tip.offsetWidth, h = tip.offsetHeight;
      let tx = x + 16, ty = y + 14;
      if (tx + w > innerWidth - 8) tx = x - w - 16;
      if (ty + h > innerHeight - 8) ty = y - h - 14;
      tip.style.left = Math.max(8, tx) + "px"; tip.style.top = Math.max(8, ty) + "px";
    },
    hide() { tip.classList.remove("on"); },
  };

  // tiny 1-5 rating histogram as inline SVG
  B.histSVG = (h, color, w = 120, ht = 34) => {
    const m = Math.max(...h), bw = w / 5;
    return `<svg width="${w}" height="${ht}" viewBox="0 0 ${w} ${ht}" aria-hidden="true">` +
      h.map((p, i) => `<rect x="${i * bw + 1}" y="${ht - (p / m) * (ht - 2)}" width="${bw - 2}" height="${(p / m) * (ht - 2)}" rx="2" fill="${color}"/>`).join("") + `</svg>`;
  };

  B.filmTip = (film, extra = "") => {
    const t = B.theme();
    const emo = film.top ? `<div class="row"><span>review mood</span><b>${film.top}</b></div>` : "";
    const q = film.q && film.q[0] ? `<div class="q">&ldquo;${film.q[0].t.slice(0, 150)}${film.q[0].t.length > 150 ? "&hellip;" : ""}&rdquo;</div>` : "";
    return `<h5>${film.t} <span style="font-weight:400;color:${t.ink2}">(${film.y})</span></h5>
      <div class="sub">${film.g.slice(0, 3).join(" · ")}</div>
      <div class="row"><span>Letterboxd stars</span><b>${f.r2(film.r)}</b></div>
      <div class="row"><span>MovieLens avg ± spread</span><b>${f.r2(film.ml.m)} ± ${f.r2(film.ml.s)}</b></div>
      ${film.tm ? `<div class="row"><span>budget → revenue</span><b>${f.money(film.tm.b)} → ${f.money(film.tm.rv)}</b></div>` : ""}
      ${emo}${B.histSVG(film.ml.h, t.blue)}${extra}${q}`;
  };

  // greedy label placement: tries 8 offsets around each point, avoids earlier labels and bounds
  B.placeLabels = (items, bounds, charW = 6.1) => {
    const placed = [], out = [];
    const offs = [[8, 4, "start"], [-8, 4, "end"], [8, -8, "start"], [-8, -8, "end"], [0, -12, "middle"], [0, 18, "middle"], [8, 16, "start"], [-8, 16, "end"],
      [10, -24, "start"], [-10, -24, "end"], [10, 28, "start"], [-10, 28, "end"], [0, -30, "middle"], [0, 36, "middle"], [14, -40, "start"], [-14, -40, "end"], [14, 44, "start"], [-14, 44, "end"], [0, -48, "middle"], [0, 54, "middle"]];
    for (const it of items) {
      const w = it.text.length * charW + 6, h = 14;
      let best = null;
      for (const [dx, dy, anchor] of offs) {
        const x = it.x + dx, y = it.y + dy;
        const x0 = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
        const box = { x0, x1: x0 + w, y0: y - 11, y1: y + 3 };
        if (box.x0 < bounds.x0 || box.x1 > bounds.x1 || box.y0 < bounds.y0 || box.y1 > bounds.y1) continue;
        if (placed.some((p) => !(box.x1 < p.x0 || box.x0 > p.x1 || box.y1 < p.y0 || box.y0 > p.y1))) continue;
        best = { x, y, anchor, box }; break;
      }
      if (!best) { const [dx, dy, anchor] = offs[0]; best = { x: it.x + dx, y: it.y + dy, anchor, box: { x0: it.x, x1: it.x + w, y0: it.y - 11, y1: it.y + 3 } }; }
      placed.push(best.box); out.push({ ...it, lx: best.x, ly: best.y, anchor: best.anchor });
    }
    return out;
  };

  B.onTheme = (fn) => {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", fn);
    new MutationObserver(fn).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  };
  return B;
})();
