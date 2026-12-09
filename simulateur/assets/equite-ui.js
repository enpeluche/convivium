/* =============================================================================
   Onglet « Équité » : mesure, sur la trajectoire de l'onglet Simulation, à quel point des notions d'équité
   sont respectées. Calculs : equite.js ; ici, les réglages et les quatre vues (frise, synthèse, matrice d'envie,
   marge minimale selon w). L'onglet lit la simulation (sim.ensure la prolonge, à l'identique) et ne la modifie pas.

   Chargé avant app.js : il n'utilise les globales d'app.js (sim, state, tr, fmt, $, esc, avar, aname, NAMES, info,
   xStr, fracStr, download, stamp, setTab, Charts) qu'une fois la page démarrée.
   Réglages sauvegardés à part (localStorage EQ_STORE) : la sauvegarde et les liens du simulateur sont inchangés.
   ============================================================================= */
"use strict";

const EqUI = (() => {
  const E = Equite;
  const EQ_STORE = "convivium-simulateur-equite-v1";
  const MAX_T = 20000;                 // horizon maximal analysé
  const BUDGET = 2e6;                  // pas de rejeu au plus pour l'échelle « fenêtres » (≈ 0,1 s)
  const BUDGET_W = 1e6;                // idem pour chaque point de la courbe « marge minimale selon w »
  const DEF = { val: "comptage", droits: "egaux", contrat: null, echelle: "prefixe", w: 20, notion: "wprop", T: 200, tsel: null };
  const st = { ...DEF };
  let C = null;                        // calculs en cours d'affichage, voir calcule()
  let job = 0;                         // jeton du calcul de la courbe (par morceaux, interrompu si les réglages changent)
  let hovF = null, hovC = null;        // survol de la frise et de la courbe
  const NOMS = { wprop: "WPROP", wprop1: "WPROP1", ef: "EF", ef1: "EF1", wef: "WEF", quota: "Quota" };

  /* ---------- Réglages ---------- */
  function load() {
    try {
      const o = JSON.parse(localStorage.getItem(EQ_STORE));
      if (!o || typeof o !== "object") return;
      if (E.VALUATIONS.includes(o.val)) st.val = o.val;
      if (E.DROITS.includes(o.droits)) st.droits = o.droits;
      if (Array.isArray(o.contrat)) st.contrat = o.contrat;
      if (E.ECHELLES.includes(o.echelle)) st.echelle = o.echelle;
      if (Number.isInteger(o.w) && o.w >= 1 && o.w <= MAX_T) st.w = o.w;
      if (E.NOTIONS.includes(o.notion)) st.notion = o.notion;
      if (Number.isInteger(o.T) && o.T >= 1 && o.T <= MAX_T) st.T = o.T;
    } catch (e) { /* stockage indisponible */ }
  }
  function save() {
    try { const { tsel, ...o } = st; localStorage.setItem(EQ_STORE, JSON.stringify(o)); } catch (e) { /* stockage indisponible */ }
  }
  const visible = () => state.tab === "eq";
  const unite = () => tr("eq_unit_" + st.val);

  /* ---------- Calculs ----------
     C = { sim, T, val, wkey, traj, w, wNote, pre, fen, win, pas, syn: { pre, fen }, ms, courbe: [{ win, pas, syn }], tailles } */
  function droitsCourants(n) {
    if (st.droits === "contrat" && !E.contratValide(st.contrat, n)) st.contrat = Array(n).fill(1);
    return E.droits(st.droits, sim.lam.map((l, i) => ({ lam: l, sig: sim.sig[i] })), st.contrat);
  }
  function calcule() {
    const t0 = performance.now(), T = Math.max(1, Math.min(MAX_T, st.T));
    const w = droitsCourants(sim.n), wkey = Array.from(w).join(","), win = Math.max(1, Math.min(st.w, T));
    const same = C && C.sim === sim && C.T === T;
    const traj = same ? C.traj : E.trajectoire(sim, T);
    const preOk = same && C.val === st.val && C.wkey === wkey;
    const pre = preOk ? C.pre : E.prefixe(traj, st.val, w);
    let fen = preOk && C.win === win ? C.fen : null, pas = fen ? C.pas : 1;
    if (!fen) { pas = E.pasFenetres(traj, st.val, win, BUDGET); fen = E.fenetres(traj, st.val, w, win, pas); }
    const courbe = preOk ? C.courbe : null;
    C = { sim, T, val: st.val, wkey, traj, w, pre, fen, win, pas, syn: { pre: E.synthese(pre), fen: E.synthese(fen) },
      ms: performance.now() - t0, courbe: courbe || [], tailles: preOk ? C.tailles : E.taillesFenetres(T) };
    if (!courbe) lanceCourbe();
    if (st.tsel === null || st.tsel > T) st.tsel = T;
  }
  /** Courbe « marge minimale selon w » : une taille de fenêtre par morceau, sans bloquer la page */
  function lanceCourbe() {
    const my = ++job, K = C;
    let k = 0;
    const morceau = () => {
      if (my !== job || K !== C) return;
      const t0 = performance.now();
      while (k < K.tailles.length && performance.now() - t0 < 40) {
        const win = K.tailles[k++], pas = E.pasFenetres(K.traj, K.val, win, BUDGET_W);
        K.courbe.push({ win, pas, syn: E.synthese(E.fenetres(K.traj, K.val, K.w, win, pas)) });
      }
      if (visible()) { drawCourbe(); renderStatus(); }
      if (k < K.tailles.length) setTimeout(morceau, 0);
    };
    setTimeout(morceau, 0);
  }
  /** Marges de l'échelle choisie : { res, times } (final : le préfixe en T) */
  function echelle() {
    if (st.echelle === "fenetre") return { res: C.fen, times: C.fen.times };
    if (st.echelle === "final") return { res: C.pre, times: [C.T] };
    return { res: C.pre, times: C.pre.times };
  }
  function notionOk() { if (!E.notionsPour(st.val).includes(st.notion)) st.notion = "wprop"; }
  /** Instant de la matrice, ramené aux instants de l'échelle */
  function tSel() {
    if (st.echelle === "final") return C.T;
    const lo = st.echelle === "fenetre" ? C.win : 1;
    return Math.max(lo, Math.min(C.T, st.tsel ?? C.T));
  }

  /* ---------- Couleurs : échelle divergente rouge (violée), gris (0), bleu (respectée) ---------- */
  function rgb(c) {
    c = String(c).trim();
    if (c[0] === "#") {
      if (c.length === 4) c = "#" + [...c.slice(1)].map(h => h + h).join("");
      const v = parseInt(c.slice(1, 7), 16);
      return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    }
    const m = c.match(/\d+(\.\d+)?/g);
    return m ? m.slice(0, 3).map(Number) : [128, 128, 128];
  }
  const mix = (a, b, f) => `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(",")})`;
  function palette() { return { neg: rgb(Charts.css("--eq-neg")), mid: rgb(Charts.css("--eq-mid")), pos: rgb(Charts.css("--eq-pos")) }; }
  /** Bornes de l'échelle : la pire violation et la plus grande marge respectée */
  function bornes(vals, k) {
    let neg = 0, pos = 0;
    for (const m of vals) { if (!Number.isFinite(m)) continue; if (E.violee(k, m)) neg = Math.max(neg, -m); else pos = Math.max(pos, m); }
    return { neg: neg || 1, pos: pos || 1 };
  }
  /** Couleur d'une marge : une violation est toujours bien visible (au moins 30 % de rouge), même minuscule */
  function couleur(m, k, sc, P, cap = 1) {
    if (!Number.isFinite(m)) return null;
    if (E.violee(k, m)) return mix(P.mid, P.neg, cap * (0.3 + 0.7 * Math.sqrt(Math.min(1, -m / sc.neg))));
    if (m <= E.EPS) return mix(P.mid, P.mid, 0);
    return mix(P.mid, P.pos, cap * (0.15 + 0.85 * Math.sqrt(Math.min(1, m / sc.pos))));
  }
  const gradient = P => `linear-gradient(90deg, ${mix(P.mid, P.neg, 1)}, ${mix(P.mid, P.neg, 0.3)} 49.5%, ${mix(P.mid, P.mid, 0)} 50%, ${mix(P.mid, P.pos, 0.15)} 50.5%, ${mix(P.mid, P.pos, 1)})`;

  /* ---------- Canvas ---------- */
  function setup(cv) {
    const box = cv.parentElement, dpr = window.devicePixelRatio || 1, W = box.clientWidth, H = box.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    return [g, W, H];
  }
  function niceStep(range, count) {
    const raw = range / Math.max(1, count), p = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw - 1e-12) return m * p;
    return 10 * p;
  }
  function tip(cv) {
    let el = cv.parentElement.querySelector(".tip");
    if (!el) { el = document.createElement("div"); el.className = "tip"; el.hidden = true; cv.parentElement.appendChild(el); }
    return el;
  }
  function placeTip(el, cv, x, y) {
    el.hidden = false;
    const bw = cv.parentElement.clientWidth, tw = el.offsetWidth;
    el.style.left = (x + 14 + tw > bw ? Math.max(0, x - 14 - tw) : x + 14) + "px";
    el.style.top = Math.max(0, y - 10) + "px";
  }
  /** Libellé des biens d'un instant de l'échelle */
  function biens(t) {
    if (st.echelle === "fenetre") return tr("eq_t_win", { a: t - C.win, t });
    return `t = ${t}`;
  }

  /* =============================================================================
     1. Frise de violation : agents en lignes, temps en colonnes
     ============================================================================= */
  let F = null;                        // géométrie du dernier tracé, pour le survol
  function drawFrise() {
    const cv = $("c-eqfrise"), box = cv.parentElement, n = sim.n;
    box.style.setProperty("--rows", n);
    const [g, W, H] = setup(cv);
    const { res, times } = echelle(), k = st.notion, M = res.m[k];
    $("eqfrisetitle").innerHTML = tr("eq_frise_title", { notion: NOMS[k], val: tr("eq_val_" + st.val).toLowerCase() });
    const L = 40, R = 12, T0 = 6, B = 26, pw = W - L - R, rh = Math.min(30, (H - T0 - B) / n);
    F = null;
    if (pw < 40 || !times.length) { tip(cv).hidden = true; return; }
    const P = palette(), vals = [];
    for (const t of times) for (let i = 0; i < n; i++) vals.push(M[t * n + i]);
    const sc = bornes(vals, k);
    // abscisses : la case de l'instant t va de l'instant évalué précédent (ou t − 1) à t
    const t0 = times[0] - 1, t1 = times[times.length - 1], X = t => L + (t - t0) / (t1 - t0) * pw;
    const wide = pw / times.length >= 3;
    g.font = `11px ${Charts.css("--font")}`;
    if (st.echelle === "final") {
      g.textAlign = "center"; g.textBaseline = "middle";
      for (let i = 0; i < n; i++) {
        const m = M[t1 * n + i];
        g.fillStyle = couleur(m, k, sc, P); g.fillRect(L, T0 + i * rh + 1, pw, rh - 2);
        g.fillStyle = Charts.css("--fg"); g.fillText(`${fmt(m)} ${unite()}`, L + pw / 2, T0 + (i + 0.5) * rh);
      }
    } else if (wide) {
      for (let j = 0; j < times.length; j++) {
        const xa = X(j ? times[j - 1] : t0), xb = X(times[j]);
        for (let i = 0; i < n; i++) { g.fillStyle = couleur(M[times[j] * n + i], k, sc, P); g.fillRect(xa + 0.5, T0 + i * rh + 1, Math.max(1, xb - xa - 1), rh - 2); }
      }
    } else {                           // plus d'instants que de pixels : la pire marge de chaque colonne de pixels
      const cols = Math.ceil(pw), worst = new Float64Array(cols * n).fill(Infinity);
      for (let j = 0; j < times.length; j++) {
        const ca = Math.max(0, Math.floor(X(j ? times[j - 1] : t0) - L)), cb = Math.min(cols - 1, Math.max(ca, Math.ceil(X(times[j]) - L) - 1));
        for (let c = ca; c <= cb; c++) for (let i = 0; i < n; i++) { const m = M[times[j] * n + i]; if (m < worst[c * n + i]) worst[c * n + i] = m; }
      }
      for (let i = 0; i < n; i++) {
        let c = 0;
        while (c < cols) {                                     // regroupe les pixels voisins de même couleur
          const col = couleur(worst[c * n + i], k, sc, P); let c2 = c + 1;
          while (c2 < cols && couleur(worst[c2 * n + i], k, sc, P) === col) c2++;
          if (col) { g.fillStyle = col; g.fillRect(L + c, T0 + i * rh + 1, c2 - c, rh - 2); }
          c = c2;
        }
      }
    }
    // agents
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = `600 11px ${Charts.css("--font")}`;
    for (let i = 0; i < n; i++) {
      const y = T0 + i * rh + rh / 2;
      g.fillStyle = acol(i); g.beginPath(); g.roundRect ? g.roundRect(8, y - 9, 22, 18, 4) : g.rect(8, y - 9, 22, 18); g.fill();
      g.fillStyle = "#fff"; g.fillText(NAMES[i], 19, y + 0.5);
    }
    // axe du temps
    g.fillStyle = Charts.css("--muted"); g.font = `11px ${Charts.css("--font")}`; g.textBaseline = "top";
    if (st.echelle === "final") { g.fillText(`t = ${t1}`, L + pw / 2, T0 + n * rh + 7); }
    else {
      const xs = Math.max(1, Math.round(niceStep(t1 - t0, Math.max(2, Math.floor(pw / 80)))));
      for (let t = Math.ceil(t0 / xs) * xs; t <= t1; t += xs) { g.fillText(String(t), X(t), T0 + n * rh + 7); g.fillRect(Math.round(X(t)), T0 + n * rh, 1, 4); }
      // instant de la matrice
      const ts = tSel(), x = X(ts);
      g.strokeStyle = Charts.css("--fg"); g.lineWidth = 2; g.beginPath(); g.moveTo(x, T0 - 2); g.lineTo(x, T0 + n * rh + 2); g.stroke();
    }
    F = { L, T0, pw, rh, n, t0, t1, X, times, k, M };
    // légende : bornes de l'échelle
    $("eqbar").style.background = gradient(P);
    $("eqbarneg").textContent = fmt(-sc.neg); $("eqbarpos").textContent = fmt(sc.pos);
    if (hovF) renderTipF();
  }
  /** Instants évalués couverts par l'abscisse px (une case, ou plusieurs dans une colonne de pixels) */
  function instantsSous(px) {
    const { L, pw, t0, t1, times } = F, ta = t0 + (px - L) / pw * (t1 - t0), tb = t0 + (px + 1 - L) / pw * (t1 - t0);
    let lo = 0, hi = times.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (times[mid] < ta) lo = mid + 1; else hi = mid; }
    const out = [];
    for (let j = lo; j < times.length && (times[j] <= tb || !out.length); j++) out.push(times[j]);
    return out;
  }
  function renderTipF() {
    const el = tip($("c-eqfrise"));
    if (!F || !hovF) { el.hidden = true; return; }
    const { x, y } = hovF, i = Math.floor((y - F.T0) / F.rh);
    if (x < F.L || x > F.L + F.pw || i < 0 || i >= F.n) { el.hidden = true; hovF.t = null; return; }
    const L = st.echelle === "final" ? [F.t1] : instantsSous(x), k = F.k, n = F.n;
    let tw = L[0];
    for (const t of L) if (F.M[t * n + i] < F.M[tw * n + i]) tw = t;
    hovF.t = tw;
    const m = F.M[tw * n + i], v = E.violee(k, m), jp = E.PAIRES.includes(k) ? echelle().res.jpire[k][tw * n + i] : -1;
    const span = L.length > 1 ? `<div class="muted">${tr("eq_tip_span", { a: L[0], b: L[L.length - 1] })}</div>` : "";
    el.innerHTML = `<b><span class="sw" style="background:${avar(i)}"></span>${esc(aname(i))} · ${biens(tw)}</b>${span}` +
      `<div class="${v ? "minus" : "on"}">${NOMS[k]} : ${tr(v ? "eq_viol" : "eq_resp")}<span class="v">${fmt(m)}</span></div>` +
      (jp >= 0 ? `<div>${tr("eq_tip_env", { j: esc(aname(jp)) })}</div>` : "") +
      `<div class="muted">${tr("eq_tip_click")}</div>`;
    placeTip(el, $("c-eqfrise"), x, y);
  }

  /* =============================================================================
     2. Tableau de synthèse : notion × échelle
     ============================================================================= */
  function renderSynthese() {
    const n = sim.n, S = C.syn, K = E.notionsPour(st.val), T = C.T, pct = f => (Number.isFinite(f) ? fmt(100 * f) + " %" : "—");
    const ou = (s, fen) => (s.agent < 0 ? "" : ` <span class="muted">(${esc(aname(s.agent))}, ${fen ? `[${s.t - C.win}, ${s.t})` : `t = ${s.t}`})</span>`);
    const cell = (k, s, fen) => `<td class="${s.viol ? "viol" : "okc"}">${pct(s.frac)}</td><td class="${E.violee(k, s.pire) ? "viol" : ""}">${fmt(s.pire)}${ou(s, fen)}</td>`;
    const H = tr("eq_syn_cols").map(c => c.replace("{w}", C.win).replace("{T}", T));
    let h = `<thead><tr><th rowspan="2">${H[0]}</th><th colspan="2">${H[1]}</th><th colspan="2">${H[2]}</th><th colspan="2">${H[3]}</th></tr>` +
      `<tr><th>${H[4]}</th><th>${H[5]}</th><th>${H[4]}</th><th>${H[5]}</th><th>${H[6]}</th><th>${H[7]}</th></tr></thead><tbody>`;
    for (const k of K) {
      let fm = Infinity, fi = -1;
      for (let i = 0; i < n; i++) { const m = C.pre.m[k][T * n + i]; if (m < fm) { fm = m; fi = i; } }
      const fv = E.violee(k, fm);
      h += `<tr data-notion="${k}" class="${k === st.notion ? "sel" : ""}" tabindex="0"><td><b>${NOMS[k]}</b></td>${cell(k, S.pre[k], false)}${cell(k, S.fen[k], true)}` +
        `<td class="${fv ? "viol" : "okc"}">${fv ? "✗ " + tr("eq_viol") : "✓ " + tr("eq_resp")}</td><td class="${fv ? "viol" : ""}">${fmt(fm)}` +
        `${fi >= 0 ? ` <span class="muted">(${esc(aname(fi))})</span>` : ""}</td></tr>`;
    }
    $("eqsyn").innerHTML = h + "</tbody>";
    $("eqsyntitle").textContent = tr("eq_syn_title", { val: tr("eq_val_" + st.val).toLowerCase(), u: unite() });
    $("eqsynnote").textContent = C.pas > 1 ? tr("eq_syn_pas", { w: C.win, p: C.pas }) : "";
    $("eqsyn").querySelectorAll("tr[data-notion]").forEach(r => {
      const pick = () => { st.notion = r.dataset.notion; save(); renderNotion(); renderSynthese(); drawFrise(); };
      r.addEventListener("click", pick);
      r.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    });
  }

  /* =============================================================================
     3. Matrice d'envie à l'instant choisi : M[i][j] = v_i(B_j) − v_i(B_i)
     ============================================================================= */
  function renderMatrice() {
    const n = sim.n, t = tSel(), a = st.echelle === "fenetre" ? t - C.win : 0;
    const I = E.instant(C.traj, st.val, C.w, a, t), P = palette();
    let mx = 0; for (const row of I.envie) for (const v of row) mx = Math.max(mx, Math.abs(v));
    const sc = { neg: mx || 1, pos: mx || 1 };
    let h = `<thead><tr><th class="corner">${tr("eq_mat_corner")}</th>${Array.from({ length: n }, (_, j) => `<th>${chipName(j)}</th>`).join("")}</tr></thead><tbody>`;
    for (let i = 0; i < n; i++) {
      h += `<tr data-agent="${i}"><th>${chipName(i)}</th>`;
      for (let j = 0; j < n; j++) {
        const v = I.envie[i][j];
        if (i === j) { h += `<td class="diag">—</td>`; continue; }
        const bg = couleur(-v, "ef", sc, P, 0.55), lab = tr(v > E.EPS ? "eq_mat_env" : "eq_mat_noenv", { i: esc(aname(i)), j: esc(aname(j)) });
        h += `<td style="background:${bg}" title="${lab}">${fmt(v)}</td>`;
      }
      h += "</tr>";
    }
    $("eqmat").innerHTML = h + "</tbody>";
    const where = st.echelle === "fenetre" ? tr("eq_mat_fen", { a, t }) : tr(st.echelle === "final" ? "eq_mat_final" : "eq_mat_pref", { t });
    $("eqmattitle").textContent = tr("eq_mat_title", { t });
    $("eqmatwhere").textContent = where;
    $("eqmathint").innerHTML = tr(st.val === "delai" ? "eq_mat_hint_c" : "eq_mat_hint_v");
    const S = $("eqtsel"), lo = st.echelle === "fenetre" ? C.win : 1;
    S.min = lo; S.max = C.T; S.value = t; S.disabled = st.echelle === "final" || C.T <= lo;
    $("eqtselval").textContent = t;
  }

  /* =============================================================================
     4. Marge minimale en fonction de la taille de fenêtre w (axe logarithmique)
     ============================================================================= */
  let G = null;
  const serieCol = k => Charts.css("--eqs" + (E.NOTIONS.indexOf(k) + 1));
  function drawCourbe() {
    const cv = $("c-eqcourbe"), [g, W, H] = setup(cv), D = C.courbe, K = E.notionsPour(st.val), T = C.T;
    const L = 52, R = 70, T0 = 12, B = 34, pw = W - L - R, ph = H - T0 - B;
    G = null;
    $("eqcourbecalc").textContent = D.length < C.tailles.length ? tr("eq_courbe_calc", { k: D.length, n: C.tailles.length }) : "";
    const smp = D.filter(d => d.pas > 1);
    $("eqcourbesample").textContent = smp.length ? tr("eq_courbe_sample", { w: smp[0].win, p: Math.max(...smp.map(d => d.pas)) }) : "";
    if (pw < 40 || ph < 40 || !D.length) return;
    let lo = 0, hi = 0;
    for (const d of D) for (const k of K) { const v = d.syn[k].pire; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    const span = hi - lo || 1; lo -= 0.08 * span; hi += 0.08 * span;
    const lw = Math.log(Math.max(2, T)), X = w => L + (T <= 1 ? 0.5 : Math.log(w) / lw) * pw, Y = v => T0 + (1 - (v - lo) / (hi - lo)) * ph;
    const font = Charts.css("--font");
    // grille et axes
    g.font = `11px ${font}`; g.textAlign = "right"; g.textBaseline = "middle"; g.lineWidth = 1;
    const ys = niceStep(hi - lo, Math.max(3, Math.floor(ph / 44)));
    for (let y = Math.ceil(lo / ys) * ys; y <= hi + 1e-9; y += ys) {
      g.strokeStyle = Math.abs(y) < ys * 1e-6 ? Charts.css("--line-strong") : Charts.css("--grid");
      g.lineWidth = Math.abs(y) < ys * 1e-6 ? 1.5 : 1;
      g.beginPath(); g.moveTo(L, Y(y)); g.lineTo(L + pw, Y(y)); g.stroke();
      g.fillStyle = Charts.css("--muted"); g.fillText(fmt(Math.round(y / ys) * ys), L - 7, Y(y));
    }
    g.textAlign = "center"; g.textBaseline = "top";
    const ticks = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].filter(v => v <= T);
    for (const v of ticks) { g.fillStyle = Charts.css("--muted"); g.fillText(String(v), X(v), T0 + ph + 6); g.fillStyle = Charts.css("--grid"); g.fillRect(Math.round(X(v)), T0, 1, ph); }
    g.fillStyle = Charts.css("--muted"); g.fillText(tr("eq_courbe_x"), L + pw / 2, T0 + ph + 20);
    g.save(); g.translate(12, T0 + ph / 2); g.rotate(-Math.PI / 2); g.textBaseline = "middle"; g.fillText(tr("eq_courbe_y", { u: unite() }), 0, 0); g.restore();
    // w choisi
    if (st.w >= 1 && st.w <= T) {
      g.strokeStyle = Charts.css("--muted"); g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(Math.min(st.w, T)), T0); g.lineTo(X(Math.min(st.w, T)), T0 + ph); g.stroke(); g.setLineDash([]);
    }
    // courbes : la notion choisie au premier plan
    const ordre = [...K.filter(k => k !== st.notion), st.notion].filter(k => K.includes(k)), ends = [];
    for (const k of ordre) {
      const col = serieCol(k), sel = k === st.notion;
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = sel ? 3 : 2; g.lineJoin = "round"; g.globalAlpha = sel || !st.notion ? 1 : 0.75;
      g.beginPath(); D.forEach((d, j) => { const x = X(d.win), y = Y(d.syn[k].pire); j ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
      for (const d of D) { g.beginPath(); g.arc(X(d.win), Y(d.syn[k].pire), sel ? 4.5 : 4, 0, 7); g.fill(); g.strokeStyle = Charts.css("--panel"); g.lineWidth = 1.5; g.stroke(); }
      g.globalAlpha = 1;
      const last = D[D.length - 1]; ends.push({ k, y: Y(last.syn[k].pire), x: X(last.win) });
    }
    // étiquettes directes en bout de courbe (texte en encre de texte, trait de couleur devant)
    ends.sort((a, b) => a.y - b.y);
    for (let j = 1; j < ends.length; j++) ends[j].y = Math.max(ends[j].y, ends[j - 1].y + 13);
    for (let j = ends.length - 1, lim = T0 + ph; j >= 0; j--) { ends[j].y = Math.min(ends[j].y, lim); lim = ends[j].y - 13; }
    g.font = `600 11px ${font}`; g.textAlign = "left"; g.textBaseline = "middle";
    for (const e of ends) {
      const x = L + pw + 8;
      g.strokeStyle = serieCol(e.k); g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, e.y); g.lineTo(x + 10, e.y); g.stroke();
      g.fillStyle = e.k === st.notion ? Charts.css("--fg") : Charts.css("--muted"); g.fillText(NOMS[e.k], x + 14, e.y);
    }
    g.strokeStyle = Charts.css("--line"); g.lineWidth = 1; g.strokeRect(L + 0.5, T0 + 0.5, pw - 1, ph - 1);
    G = { L, T0, pw, ph, X, D, K };
    // repère du survol
    if (hovC && hovC.d) { g.strokeStyle = Charts.css("--muted"); g.globalAlpha = 0.6; g.beginPath(); g.moveTo(X(hovC.d.win), T0); g.lineTo(X(hovC.d.win), T0 + ph); g.stroke(); g.globalAlpha = 1; }
    $("eqlegend").innerHTML = K.map(k => `<button type="button" data-notion="${k}" class="${k === st.notion ? "on" : ""}" aria-pressed="${k === st.notion}"><i style="background:${serieCol(k)}"></i>${NOMS[k]}</button>`).join("");
    $("eqlegend").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { st.notion = b.dataset.notion; save(); renderNotion(); renderSynthese(); drawFrise(); drawCourbe(); }));
  }
  function renderTipC() {
    const cv = $("c-eqcourbe"), el = tip(cv);
    if (!G || !hovC || hovC.x < G.L - 10 || hovC.x > G.L + G.pw + 10) { el.hidden = true; if (hovC) hovC.d = null; return; }
    let best = null, bd = Infinity;
    for (const d of G.D) { const dd = Math.abs(G.X(d.win) - hovC.x); if (dd < bd) { bd = dd; best = d; } }
    hovC.d = best;
    const rows = G.K.map(k => ({ k, s: best.syn[k] })).sort((a, b) => a.s.pire - b.s.pire);
    el.innerHTML = `<b>w = ${best.win}</b>` + (best.pas > 1 ? ` <span class="muted">· ${tr("eq_tip_pas", { p: best.pas })}</span>` : "") +
      rows.map(({ k, s }) => `<div class="${k === st.notion ? "on" : ""}"><i class="key" style="background:${serieCol(k)}"></i>${NOMS[k]}` +
        `<span class="v ${E.violee(k, s.pire) ? "minus" : ""}">${fmt(s.pire)}</span><span class="muted pct">${fmt(100 * s.frac)} %</span></div>`).join("") +
      `<div class="muted">${tr("eq_tip_setw")}</div>`;
    placeTip(el, cv, G.X(best.win), hovC.y);
  }

  /* =============================================================================
     Panneau de réglages
     ============================================================================= */
  function tex(el, s) { if (window.katex) katex.render(s, el, { throwOnError: false, macros: { ...TEX_MACROS } }); else el.textContent = s; }
  const VAL_TEX = {
    comptage: "v_i(B) = |B|",
    utiles: "v_i(B) = |B| - \\sum_{k \\in B} \\gamma_i^B(k)",
    delai: "c_i(B) = \\frac{1}{L} \\sum_{k} \\frac{u_i^B(k)}{\\lambda_i}",
  };
  const NOTION_TEX = {
    wprop: "v_i(B_i) \\ge w_i\\, v_i(M)",
    wprop1: "\\exists g \\in M \\setminus B_i,\\; v_i(B_i \\cup \\{g\\}) \\ge w_i\\, v_i(M)",
    ef: "\\forall j,\\; v_i(B_i) \\ge v_i(B_j)",
    ef1: "\\forall j\\, \\exists g \\in B_j,\\; v_i(B_i) \\ge v_i(B_j \\setminus \\{g\\})",
    wef: "\\forall j,\\; \\frac{v_i(B_i)}{w_i} \\ge \\frac{v_i(B_j)}{w_j}",
    quota: "\\bigl|\\,N_i - w_i\\,|M|\\,\\bigr| < 1",
  };
  function renderTraj() {
    const c = state.cfg, P = tr("presets"), scen = state.preset !== "custom" && P[state.preset] ? P[state.preset] : tr("scenario_custom");
    const pol = c.policy === "rr" ? `${tr("pol_rr")} (${c.order.map(i => NAMES[i]).join(", ")})` : `${tr("pol_" + c.policy)} (χ${state.lang === "fr" ? " : " : ": "}${tr("chi_" + c.chi).toLowerCase()})`;
    const extra = [];
    if (c.powers.length || c.boosts.length) extra.push(tr("eq_traj_pw"));
    if (sim.rel.on) extra.push(tr("eq_traj_rel"));
    $("eqtraj").innerHTML = `<b>${esc(scen)}</b><br>${esc(pol)}<br>${sim.n} ${tr("eq_agents")} · X = ${xStr(info.Xf)} (${tr("regime_" + info.regime)})` +
      (extra.length ? `<br><span class="muted">${extra.join(" ")}</span>` : "");
  }
  function renderDroits() {
    const n = sim.n, w = C ? C.w : droitsCourants(n), contrat = st.droits === "contrat";
    $("eqdroits").value = st.droits;
    $("eqdroitshint").innerHTML = tr("eq_droits_hint_" + st.droits);
    $("eqwhead").hidden = !contrat;
    $("eqwtab").innerHTML = Array.from({ length: n }, (_, i) => `<tr data-agent="${i}"><td>${chipName(i)}</td>` +
      `<td class="x">${fracStr(sim.lam[i], sim.sig[i])}</td>` +
      (contrat ? `<td><input type="number" id="eqc-${i}" min="0" step="any" value="${st.contrat[i]}" aria-label="${tr("eq_col_saisi")} ${NAMES[i]}"></td>` : "") +
      `<td class="w">${fmt(w[i])}</td></tr>`).join("");
    $("eqwtab").querySelectorAll("input").forEach(inp => {
      inp.addEventListener("change", () => {
        const i = +inp.id.split("-")[1], v = Number(inp.value);
        if (!Number.isFinite(v) || v <= 0) { flash(tr("eq_err_contrat"), "eqwmsg"); inp.value = st.contrat[i]; return; }
        st.contrat = st.contrat.slice(); st.contrat[i] = v; changed();
      });
      inp.addEventListener("keydown", e => { if (e.key === "Enter") inp.blur(); });
    });
  }
  function renderNotion() {
    notionOk();
    const K = E.notionsPour(st.val);
    $("eqnotion").querySelectorAll("button").forEach(b => {
      b.setAttribute("aria-pressed", b.dataset.v === st.notion); b.disabled = !K.includes(b.dataset.v);
      b.title = b.disabled ? tr("eq_quota_only") : "";
    });
    tex($("eqnotiontex"), NOTION_TEX[st.notion]);
    $("eqnotionhint").innerHTML = tr("eq_def_" + st.notion) + (st.val === "delai" && st.notion !== "ef" ? " " + tr("eq_def_delai") : "");
  }
  function renderControls() {
    $("eqval").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === st.val));
    tex($("eqvaltex"), VAL_TEX[st.val]);
    $("eqvalhint").innerHTML = tr("eq_val_hint_" + st.val);
    $("eqech").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === st.echelle));
    $("eqechhint").innerHTML = tr("eq_ech_hint_" + st.echelle);
    $("eqT").value = st.T; $("eqw").value = st.w; $("eqw").max = MAX_T;
    $("eqwbox").classList.toggle("dim", st.echelle !== "fenetre");
    renderNotion();
  }
  function renderStatus() {
    if (!C) return;
    const L = [tr("eq_status", { ms: fmt(Math.round(C.ms)) })];
    if (C.pas > 1) L.push(tr("eq_status_pas", { w: C.win, p: C.pas }));
    if (st.w > C.T) L.push(tr("eq_w_big", { w: st.w, T: C.T }));
    if (C.courbe.length < C.tailles.length) L.push(tr("eq_courbe_calc", { k: C.courbe.length, n: C.tailles.length }));
    $("eqstatus").textContent = L.join(" ");
  }
  function flash(html, id) {
    const m = $(id); m.innerHTML = html; m.hidden = false;
    clearTimeout(m._t); m._t = setTimeout(() => { m.hidden = true; }, 6000);
  }

  /* ---------- Mises à jour ---------- */
  /** Après un changement de réglage qui touche aux calculs */
  function changed() { save(); calcule(); renderAllViews(); }
  function renderAllViews() {
    if (!visible() || !C) return;
    renderTraj(); renderControls(); renderDroits(); renderSynthese(); renderMatrice(); renderStatus();
    drawFrise(); drawCourbe();
  }
  /** L'onglet devient visible : recalcule si la simulation ou ses réglages ont changé */
  function show() {
    if (st.droits === "contrat" && !E.contratValide(st.contrat, sim.n)) st.contrat = null;
    if (!C || C.sim !== sim) { C = null; st.tsel = null; }
    calcule(); renderAllViews();
  }
  /** Redessine les tracés (redimensionnement, thème) */
  function draw() { if (visible() && C && C.sim === sim) { drawFrise(); drawCourbe(); } }
  /** Textes de l'onglet (langue) */
  function renderStatic() {
    const o = tr("eq_droits_opts");
    $("eqdroits").innerHTML = E.DROITS.map(k => `<option value="${k}">${o[k]}</option>`).join("");
    $("eqdroits").value = st.droits;
    if (visible() && C && C.sim === sim) renderAllViews();
  }

  /** Image d'un tracé : titre au-dessus, fond opaque (comme les autres PNG du simulateur) */
  function exportPng(id, title, name) {
    const cv = $(id), dpr = window.devicePixelRatio || 1, head = 34 * dpr, out = document.createElement("canvas");
    out.width = cv.width; out.height = cv.height + head;
    const g = out.getContext("2d");
    g.fillStyle = Charts.css("--panel"); g.fillRect(0, 0, out.width, out.height);
    g.scale(dpr, dpr); g.fillStyle = Charts.css("--fg"); g.font = `600 14px ${Charts.css("--font")}`; g.textBaseline = "top";
    g.fillText(title, 12, 10);
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(cv, 0, head);
    out.toBlob(b => download(`${name}_${stamp()}_T${C.T}.png`, b), "image/png");
  }

  function init() {
    load();
    $("eqval").addEventListener("click", e => { const b = e.target.closest("button"); if (!b || b.dataset.v === st.val) return; st.val = b.dataset.v; notionOk(); changed(); });
    $("eqech").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; st.echelle = b.dataset.v; save(); renderAllViews(); });
    $("eqnotion").addEventListener("click", e => { const b = e.target.closest("button"); if (!b || b.disabled) return; st.notion = b.dataset.v; save(); renderNotion(); renderSynthese(); drawFrise(); drawCourbe(); });
    $("eqdroits").addEventListener("change", e => { st.droits = e.target.value; changed(); });
    const num = (id, key, lo, hi, after) => {
      $(id).addEventListener("change", e => {
        const v = Number(e.target.value);
        if (!Number.isInteger(v) || v < lo) { e.target.value = st[key]; return; }
        st[key] = Math.min(hi, v); e.target.value = st[key];
        if (key === "T" && v > hi) flash(tr("eq_T_cap", { max: hi }), "eqTmsg");
        after();
      });
      $(id).addEventListener("keydown", e => { if (e.key === "Enter") e.target.blur(); });
    };
    num("eqT", "T", 1, MAX_T, () => { st.tsel = null; changed(); });
    num("eqw", "w", 1, MAX_T, () => { if (st.echelle !== "fenetre") st.echelle = "fenetre"; changed(); });
    $("eqtosim").addEventListener("click", () => setTab("sim"));
    $("eqtsel").addEventListener("input", e => { st.tsel = +e.target.value; renderMatrice(); drawFrise(); });
    // frise : survol et clic (choisit l'instant de la matrice)
    const fr = $("c-eqfrise");
    fr.addEventListener("pointermove", e => { const r = fr.getBoundingClientRect(); hovF = { x: e.clientX - r.left, y: e.clientY - r.top }; renderTipF(); });
    fr.addEventListener("pointerleave", () => { hovF = null; tip(fr).hidden = true; });
    fr.addEventListener("click", () => { if (hovF && hovF.t && st.echelle !== "final") { st.tsel = hovF.t; renderMatrice(); drawFrise(); } });
    // courbe : survol, et clic pour choisir cette taille de fenêtre
    const cc = $("c-eqcourbe");
    cc.addEventListener("pointermove", e => { const r = cc.getBoundingClientRect(); hovC = { x: e.clientX - r.left, y: e.clientY - r.top }; renderTipC(); drawCourbe(); });
    cc.addEventListener("pointerleave", () => { hovC = null; tip(cc).hidden = true; drawCourbe(); });
    cc.addEventListener("click", () => { if (hovC && hovC.d) { st.w = hovC.d.win; st.echelle = "fenetre"; changed(); } });
    $("eqpngfrise").addEventListener("click", () => exportPng("c-eqfrise", `${$("eqfrisetitle").textContent} · ${tr("eq_ech_" + st.echelle)}${st.echelle === "fenetre" ? " w = " + C.win : ""}`, "equite_frise"));
    $("eqpngcourbe").addEventListener("click", () => exportPng("c-eqcourbe", `${tr("eq_courbe_title")} · ${tr("eq_val_" + st.val)}`, "equite_marge_w"));
  }

  return { init, show, draw, renderStatic, get state() { return st; }, get calc() { return C; } };
})();
