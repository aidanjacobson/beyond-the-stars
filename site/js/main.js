/* Scroll controller: maps each .step to a scene, fills in numbers from the data, wires theme + progress. */
(function () {
  const B = BTS, S = B.stats, q = new URLSearchParams(location.search);
  const films = B.films, id2 = (id) => B.byId.get(id);
  const join = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
  const names = (arr) => join(arr.map((x) => `<b>${x.t}</b>`));

  // ---------- fill dynamic copy
  const bind = {
    n_films: B.fmt.n(S.n_films), n_ml_ratings: B.fmt.n(S.n_ml_ratings), n_reviews: B.fmt.n(S.n_reviews), n_money: B.fmt.n(S.n_money),
    year_min: S.year_min, year_max: S.year_max, share_90s: B.fmt.pct(S.share_90s), corr_lb_ml: S.corr_lb_ml.toFixed(2),
    corr_rating_revenue: S.corr_rating_revenue.toFixed(2), corr_rating_budget: S.corr_rating_budget.toFixed(2), corr_rating_valence: S.corr_rating_valence.toFixed(2),
    share_losers: B.fmt.pct(S.share_losers), median_roi: S.median_roi.toFixed(1),
    same_stars: join(S.same_stars.map((p) => `<b>${id2(p.id).t}</b>`)),
    controversial: names(S.controversial.slice(0, 4)), consensus: names(S.consensus.slice(0, 4)),
    flops_loved: names(S.flops_loved.slice(0, 4)), hits_meh: names(S.hits_meh.slice(0, 4)),
    sad_beloved: names(S.sad_beloved.slice(0, 5)), fun_panned: names(S.fun_panned.slice(0, 4)),
  };
  const medOf = (a, b) => d3.median(films.filter((f) => f.y >= a && f.y < b).map((f) => f.r));
  bind.q1 = d3.quantile(films.map((f) => f.r).sort(d3.ascending), 0.25).toFixed(1); bind.q3 = d3.quantile(films.map((f) => f.r).sort(d3.ascending), 0.75).toFixed(1);
  bind.med_old = medOf(1930, 1970).toFixed(2); bind.med_90 = medOf(1990, 2000).toFixed(2);
  const ge = window.GENRE_EMO.rows, topLift = (emo) => ge.slice().sort((a, b) => b.lift[emo] - a.lift[emo])[0];
  bind.fear_genre = topLift("fear").genre.toLowerCase(); bind.fear_pct = Math.round(topLift("fear").lift.fear * 100);
  bind.amuse_genre = topLift("amusement").genre.toLowerCase(); bind.amuse_pct = Math.round(topLift("amusement").lift.amusement * 100);
  bind.sad_genre = topLift("sadness").genre.toLowerCase(); bind.sad_pct = Math.round(topLift("sadness").lift.sadness * 100);
  const lk = window.LIKES.slice().sort((a, b) => b.median - a.median);
  bind.likes_top = lk[0].emotion; bind.likes_top_n = lk[0].median;
  const adm = lk.find((d) => d.emotion === "admiration") || lk[lk.length - 1]; bind.likes_adm_n = adm.median;
  bind.likes_ratio = (lk[0].median / adm.median).toFixed(1);
  const pair = S.same_mean_pair.map(id2); if (pair.length === 2) { bind.pair_a = pair[0].t; bind.pair_b = pair[1].t; bind.pair_mean = ((pair[0].ml.m + pair[1].ml.m) / 2).toFixed(2); }
  document.querySelectorAll("[data-bind]").forEach((el) => { const v = bind[el.dataset.bind]; if (v !== undefined) el.innerHTML = v; });

  // ---------- scene helpers
  const hl = (arr, color, extra = {}) => arr.map((x) => ({ id: x.id, color, ...extra }));
  const svgText = (g, x, y, text, anchor = "start", cls = "anno") => g.append("text").attr("class", cls).attr("x", x).attr("y", y).attr("text-anchor", anchor).text(text);
  const medianLine = (g, L, box, t) => {
    const pts = d3.range(1920, 2000, 5).map((y0) => { const v = films.filter((f) => f.y >= y0 && f.y < y0 + 5).map((f) => f.r); return v.length >= 8 ? [L.x(y0 + 2.5), L.y(d3.median(v))] : null; }).filter(Boolean);
    g.append("path").attr("d", d3.line().curve(d3.curveMonotoneX)(pts)).attr("fill", "none").attr("stroke", t.ink).attr("stroke-width", 2.2);
    const first = pts[0]; svgText(g, first[0] + 2, first[1] - 14, "median film, per 5 years", "start", "lbl");
  };
  const eraBand = (g, L, box, t) => {
    medianLine(g, L, box, t);
    g.insert("rect", ":first-child").attr("x", L.x(1990)).attr("y", box.y0).attr("width", L.x(2000.9) - L.x(1990)).attr("height", box.y1 - box.y0).attr("fill", t.blue).attr("opacity", 0.1);
    svgText(g, L.x(2000.9) - 8, box.y0 + 14, `the 1990s: ${bind.share_90s} of our films`, "end", "lbl");
    g.append("line").attr("x1", L.x(2000.9)).attr("x2", L.x(2000.9)).attr("y1", box.y0).attr("y2", box.y1 + 10).attr("stroke", t.orange).attr("stroke-width", 1.5).attr("stroke-dasharray", "4 3");
    svgText(g, L.x(2000.9) - 6, box.y1 - 8, "MovieLens ratings end in 2000", "end", "lbl");
  };
  const agreeNotes = (g, L, box) => { svgText(g, box.x0 + 8, box.y0 + 14, "↑ audiences split"); svgText(g, box.x0 + 8, box.y1 - 8, "↓ audiences agree"); };
  const moneyNotes = (g, L, box, t) => {
    const a = 1e4, b = 4e8;
    g.append("line").attr("x1", L.x(a)).attr("y1", L.y(a)).attr("x2", L.x(b)).attr("y2", L.y(b)).attr("stroke", t.ink2).attr("stroke-width", 1.2).attr("stroke-dasharray", "5 4");
    svgText(g, L.x(5e4) + 8, L.y(5e4) - 10, "revenue = budget", "start", "lbl");
    svgText(g, box.x0 + 8, box.y0 + 14, "↖ made money"); svgText(g, box.x1 - 6, box.y1 - 8, "lost money ↘", "end");
    const defs = g.append("defs").append("linearGradient").attr("id", "seqg"); defs.append("stop").attr("offset", "0%").attr("stop-color", t.seq0); defs.append("stop").attr("offset", "100%").attr("stop-color", t.seq1);
    g.append("rect").attr("x", box.x0 + 8).attr("y", box.y0 + 24).attr("width", 120).attr("height", 9).attr("rx", 4).attr("fill", "url(#seqg)");
    svgText(g, box.x0 + 8, box.y0 + 48, "2 stars"); svgText(g, box.x0 + 128, box.y0 + 48, "4.5 stars", "end"); if (B.dots.size[0] >= 960) svgText(g, box.x0 + 138, box.y0 + 32, "colour = stars · size = popularity");
  };
  const valenceNotes = (g, L, box, t) => {
    g.append("line").attr("x1", box.x0 - 10).attr("x2", box.x1).attr("y1", L.y(0)).attr("y2", L.y(0)).attr("stroke", t.ink2).attr("stroke-dasharray", "4 3");
    svgText(g, box.x0 + 8, box.y0 + 14, "↑ reviews express more positive emotion"); svgText(g, box.x0 + 8, box.y1 - 8, "↓ reviews express more negative emotion");
    svgText(g, box.x1 - 6, L.y(0) - 6, `stars vs mood: r = ${bind.corr_rating_valence}`, "end", "lbl");
  };

  // pair histograms panel
  const pairEl = document.getElementById("pair");
  if (pair.length === 2) {
    pairEl.innerHTML = pair.map((f, i) => `<div class="minihist"><h4>${f.t}</h4><small>${f.y} &middot; avg ${f.ml.m.toFixed(2)} &middot; spread ${f.ml.s.toFixed(2)}</small>${B.histSVG(f.ml.h, i ? "var(--violet)" : "var(--orange)", 186, 90)}<small style="display:flex;justify-content:space-between;margin:2px 0 0"><span>1★</span><span>3★</span><span>5★</span></small></div>`).join("");
  }

  const dot = (name, opts) => () => { B.views.hide(); pairEl.classList.remove("on"); B.dots.go(name, opts); };
  const SCENES = {
    strip: dot("strip", {}),
    "strip-hook": dot("strip", { hl: hl(S.same_stars, "orange") }),
    landscape: dot("landscape", { extras: medianLine }),
    "landscape-era": dot("landscape", { extras: eraBand, dim: true, dimAlpha: 0.5 }),
    genre: () => B.views.show("genre"),
    network: () => B.views.show("network"),
    agree: dot("agree", { extras: agreeNotes }),
    "agree-pair": () => { B.views.hide(); B.dots.go("agree", { extras: agreeNotes, hl: pair.map((f, i) => ({ id: f.id, color: i ? "violet" : "orange" })) }); pairEl.classList.add("on"); },
    "agree-extremes": dot("agree", { extras: agreeNotes, hl: [...hl(S.controversial.slice(0, 4), "orange"), ...hl(S.consensus.slice(0, 4), "blue")] }),
    money: dot("money", { extras: moneyNotes }),
    "money-contrast": dot("money", { extras: moneyNotes, hl: [...hl(S.flops_loved.slice(0, 4), "violet"), ...hl(S.hits_meh.slice(0, 4), "orange")] }),
    "emo-valence": dot("valence", { extras: valenceNotes, hl: [...hl(S.sad_beloved.slice(0, 6), "violet"), ...hl(S.fun_panned.slice(0, 5), "orange")] }),
    "emo-words": () => B.views.show("words"),
    "emo-genre": () => B.views.show("genreEmo"),
    "emo-likes": () => B.views.show("likes"),
    dna: () => B.views.show("dna"),
  };

  // ---------- boot
  if (q.get("theme")) document.documentElement.dataset.theme = q.get("theme");
  B.dots.init();
  B.dna.init();
  const steps = [...document.querySelectorAll(".step")];
  let active = null;
  const activate = (el) => {
    if (el === active) return; active = el;
    steps.forEach((s) => s.classList.toggle("active", s === el));
    const run = SCENES[el.dataset.scene]; if (run) run();
    document.getElementById("stage").setAttribute("aria-label", el.querySelector("h3").textContent);
  };
  const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && activate(e.target)), { rootMargin: "-48% 0px -48% 0px" });
  steps.forEach((s) => io.observe(s));
  // first paint = scene one so the stage is never empty
  const stageObs = new IntersectionObserver((es) => { es.forEach((e) => { document.getElementById("stage").style.visibility = "visible"; }); });
  stageObs.observe(document.getElementById("stage"));
  SCENES.strip(); steps[0].classList.add("active"); active = steps[0];

  // progress bar
  const bar = document.querySelector(".progress");
  addEventListener("scroll", () => { const h = document.documentElement; bar.style.width = (h.scrollTop / (h.scrollHeight - h.clientHeight)) * 100 + "%"; }, { passive: true });

  // resize + theme
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { B.dots.resize(); B.views.rerender(); }, 150); });
  const rethemed = () => { B.dots.resize(); B.views.rerender(); };
  B.onTheme(rethemed);
  document.getElementById("theme").addEventListener("click", () => {
    const r = document.documentElement, dark = r.dataset.theme ? r.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    r.dataset.theme = dark ? "light" : "dark";
  });

  // ?scene=<id> jumps straight to a scene (used for screenshots and sharing); ?scrollto=<px> for explorer sections
  const want = q.get("scene");
  if (want) { const el = steps.find((s) => s.dataset.scene === want); if (el) { document.documentElement.style.scrollBehavior = "auto"; setTimeout(() => { const top = el.getBoundingClientRect().top + scrollY; window.scrollTo(0, top + el.offsetHeight / 2 - innerHeight / 2); activate(el); }, 50); } }
  if (q.get("go")) setTimeout(() => { document.documentElement.style.scrollBehavior = "auto"; document.getElementById(q.get("go")).scrollIntoView(); }, 50);
})();
