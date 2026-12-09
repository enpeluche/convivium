/* =============================================================================
   Onglet « Équité » : mesure, sur la trajectoire de la simulation, à quel point des notions d'équité sont respectées,
   EN DIRECT : tout se lit à l'instant t de la lecture (barre du haut, comme en Simulation et en Analyse).
   Calculs : equite.js ; ici, les réglages et les quatre vues (frise, synthèse, matrice d'envie, marge minimale selon w).

   Les marges à l'instant t ne dépendent que des instants d'avant t : on calcule une fois jusqu'à un horizon T ≥ t
   (doublé quand la lecture le dépasse, 20 000 au plus), puis on lit les résultats à t. La frise suit la fenêtre de
   temps de la simulation (horizon, ou « tout »). Synthèse, matrice et courbe : au plus 4 fois par seconde pendant la
   lecture. L'onglet lit la simulation (sim.ensure la prolonge, à l'identique) et ne la modifie pas.

   Chargé avant app.js : il n'utilise les globales d'app.js (sim, state, tr, fmt, $, esc, avar, acol, aname, chipName,
   NAMES, fracStr, download, stamp, windowRange, jump, Charts, TEX_MACROS) qu'une fois la page démarrée.
   Réglages sauvegardés à part (localStorage EQ_STORE) : la sauvegarde et les liens du simulateur sont inchangés.
   ============================================================================= */
"use strict";

const EqUI = (() => {
  const E = Equite;
  const EQ_STORE = "convivium-simulateur-equite-v1";
  const MAX_T = 20000;                 // instant maximal analysé
  const MIN_H = 256;                   // horizon de calcul minimal
  const BUDGET = 2e6;                  // pas de rejeu au plus pour l'échelle « fenêtres » (≈ 0,1 s)
  const BUDGET_W = 1e6;                // idem pour chaque point de la courbe « marge minimale selon w »
  const VIEWS_MS = 250;                // synthèse, matrice : au plus 4 fois par seconde pendant la lecture
  const DEF = { val: "comptage", droits: "egaux", contrat: null, echelle: "prefixe", w: 20, notion: "wprop" };
  const st = { ...DEF };
  let C = null;                        // calculs, voir calcule()
  let tCur = 0;                        // instant affiché : ⌊t⌋ de la lecture, plafonné à MAX_T
  let job = 0;                         // jeton du calcul de la courbe (par morceaux, interrompu si les calculs changent)
  let recalc = 0;                      // recalcul différé après un changement de scénario (curseurs, saisies rapides)
  let viewsT = -1, viewsAt = 0, viewsStale = true;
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
    } catch (e) { /* stockage indisponible */ }
  }
  function save() {
    try { localStorage.setItem(EQ_STORE, JSON.stringify(st)); } catch (e) { /* stockage indisponible */ }
  }
  const visible = () => state.tab === "eq";
  const unite = () => tr("eq_unit_" + st.val);
  /** Texte brut d'un libellé HTML (pour une infobulle) */
  const plain = h => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent; };

  /* ---------- Calculs ----------
     C = { sim, T, val, wkey, traj, w, pre (avec les valeurs P), ipre, fen, ifen, win, pas, courbe: [{ win, pas, idx }], tailles }
     ipre, ifen : index de synthèse (E.indexSynthese), lus à l'instant t par E.syntheseJusqua. */
  function droitsCourants(n) {
    if (st.droits === "contrat" && !E.contratValide(st.contrat, n)) st.contrat = Array(n).fill(1);
    return E.droits(st.droits, sim.lam.map((l, i) => ({ lam: l, sig: sim.sig[i] })), st.contrat);
  }
  const horizon = t => Math.min(MAX_T, Math.max(MIN_H, 2 * t));
  function calcule(T) {
    const w = droitsCourants(sim.n), wkey = Array.from(w).join(","), win = Math.max(1, Math.min(st.w, T));
    const same = C && C.sim === sim && C.T === T;
    const traj = same ? C.traj : E.trajectoire(sim, T);
    const preOk = same && C.val === st.val && C.wkey === wkey;
    const pre = preOk ? C.pre : E.prefixe(traj, st.val, w, true);
    const ipre = preOk ? C.ipre : E.indexSynthese(pre);
    let fen = preOk && C.win === win ? C.fen : null, pas = fen ? C.pas : 1, ifen = fen ? C.ifen : null;
    if (!fen) { pas = E.pasFenetres(traj, st.val, win, BUDGET); fen = E.fenetres(traj, st.val, w, win, pas); ifen = E.indexSynthese(fen); }
    const courbe = preOk ? C.courbe : null;
    C = { sim, T, val: st.val, wkey, traj, w, pre, ipre, fen, ifen, win, pas,
      courbe: courbe || [], tailles: preOk ? C.tailles : E.taillesFenetres(T) };
    if (!courbe) lanceCourbe();
    viewsStale = true;
  }
  /**
   * Calculs prêts pour l'instant t ? Si le scénario a changé, le recalcul est différé un instant (un curseur déplacé
   * en déclencherait des dizaines) et rien n'est redessiné d'ici là. Si la lecture dépasse l'horizon, il double.
   */
  function pret(t) {
    if (C && C.sim !== sim) {
      if (!recalc) recalc = setTimeout(() => { recalc = 0; if (visible()) { calcule(horizon(tCur)); renderAll(); } }, 120);
      return false;
    }
    if (!C || (t > C.T && C.T < MAX_T)) calcule(horizon(t));
    return true;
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
        K.courbe.push({ win, pas, idx: E.indexSynthese(E.fenetres(K.traj, K.val, K.w, win, pas)) });
      }
      if (visible()) { drawCourbe(); renderLegendeCourbe(); renderStatus(); }
      if (k < K.tailles.length) setTimeout(morceau, 0);
    };
    setTimeout(morceau, 0);
  }
  /** Marges de l'échelle choisie (« à l'instant t » : le préfixe) et leur index de synthèse */
  const echelle = () => (st.echelle === "fenetre" ? { res: C.fen, idx: C.ifen } : { res: C.pre, idx: C.ipre });
  function notionOk() { if (!E.notionsPour(st.val).includes(st.notion)) st.notion = "wprop"; }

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
  /** Bornes de l'échelle : la pire violation (min ≤ 0) et la plus grande marge respectée (max ≥ 0).
      Les deux côtés partagent la même intensité S = max(|min|, max) : le côté qui domine se voit plus foncé. */
  function bornes(vals, k) {
    let neg = 0, pos = 0;
    for (const m of vals) { if (!Number.isFinite(m)) continue; if (E.violee(k, m)) neg = Math.max(neg, -m); else pos = Math.max(pos, m); }
    const S = Math.max(neg, pos) || 1;
    return { neg: S, pos: S, min: -neg, max: pos };
  }
  // intensité d'un écart a ≥ 0 à 0 : une violation est toujours bien visible (au moins 30 % de rouge), même minuscule
  const rouge = (a, sc, P, cap = 1) => mix(P.mid, P.neg, cap * (0.3 + 0.7 * Math.sqrt(Math.min(1, a / sc.neg))));
  const bleu = (a, sc, P, cap = 1) => mix(P.mid, P.pos, cap * (0.15 + 0.85 * Math.sqrt(Math.min(1, a / sc.pos))));
  /** Couleur d'une marge */
  function couleur(m, k, sc, P, cap = 1) {
    if (!Number.isFinite(m)) return null;
    if (E.violee(k, m)) return rouge(-m, sc, P, cap);
    if (m <= E.EPS) return mix(P.mid, P.mid, 0);
    return bleu(m, sc, P, cap);
  }
  /** Dégradé de la légende, proportionnel : de la pire violation (en bas) à la plus grande marge (en haut), le 0 à sa place.
      Renvoie le dégradé CSS, ses arrêts { c, p } (p de 0 en bas à 1 en haut, pour le PNG) et la position z du 0. */
  function gradient(sc, P) {
    const span = sc.max - sc.min, mid = mix(P.mid, P.mid, 0);
    if (!(span > 0)) return { bg: mid, stops: [{ c: mid, p: 0 }, { c: mid, p: 1 }], z: null };
    const z = -sc.min / span, N = 24, stops = [];
    if (z > 0) for (let s = 0; s <= N; s++) stops.push({ c: rouge(-sc.min * (1 - s / N), sc, P), p: Math.max(0, z - 0.006) * s / N });
    stops.push({ c: mid, p: z });
    if (z < 1) for (let s = 0; s <= N; s++) stops.push({ c: bleu(sc.max * s / N, sc, P), p: Math.min(1, z + 0.006) + (1 - Math.min(1, z + 0.006)) * s / N });
    return { bg: `linear-gradient(0deg, ${stops.map(s => `${s.c} ${(100 * s.p).toFixed(2)}%`).join(", ")})`, stops, z };
  }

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
    if (st.echelle === "fenetre") return tr("eq_t_win", { a: Math.max(0, t - C.win), t });
    return `t = ${t}`;
  }

  /* =============================================================================
     1. Frise de violation : agents en lignes, temps en colonnes, dans la fenêtre de temps de la simulation
     ============================================================================= */
  let F = null;                        // géométrie du dernier tracé, pour le survol
  function drawFrise() {
    const cv = $("c-eqfrise"), box = cv.parentElement, n = C.traj.n, t = tCur;
    box.parentElement.style.setProperty("--rows", n);       // la frise et sa légende
    const [g, W, H] = setup(cv);
    const { res } = echelle(), k = st.notion, M = res.m[k], fin = st.echelle === "final";
    const L = 40, R = 12, T0 = 6, B = 26, pw = W - L - R, rh = Math.min(30, (H - T0 - B) / n);
    F = null;
    if (pw < 40) { tip(cv).hidden = true; return; }
    const P = palette(), font = Charts.css("--font");
    const [x0, x1] = windowRange(), X = v => L + (v - x0) / (x1 - x0) * pw;
    // instants évalués visibles : dans ]x0, t] ; la case de l'instant τ va de l'instant évalué précédent à τ
    const all = res.times, ja = E.nbJusqua(all, x0), jb = E.nbJusqua(all, t), times = fin ? (t >= 1 ? [t] : []) : all.slice(ja, jb);
    const avant = j => (j > 0 ? all[j - 1] : all[0] - 1);   // instant évalué qui précède all[j]
    const vals = [];
    for (const u of times) for (let i = 0; i < n; i++) vals.push(M[u * n + i]);
    const sc = bornes(vals, k);
    if (fin) {
      g.font = `11px ${font}`; g.textAlign = "center"; g.textBaseline = "middle";
      for (let i = 0; i < n; i++) {
        const m = times.length ? M[t * n + i] : NaN, col = couleur(m, k, sc, P);
        if (col) { g.fillStyle = col; g.fillRect(L, T0 + i * rh + 1, pw, rh - 2); }
        g.fillStyle = Charts.css("--fg"); g.fillText(Number.isFinite(m) ? `${fmt(m)} ${unite()}` : "—", L + pw / 2, T0 + (i + 0.5) * rh);
      }
    } else if (pw / Math.max(1, x1 - x0) >= 3) {             // assez de place : une case par instant évalué
      for (let j = 0; j < times.length; j++) {
        const xa = Math.max(L, X(avant(ja + j))), xb = X(times[j]);
        for (let i = 0; i < n; i++) {
          const col = couleur(M[times[j] * n + i], k, sc, P); if (!col) continue;
          g.fillStyle = col; g.fillRect(xa + 0.5, T0 + i * rh + 1, Math.max(1, xb - xa - 1), rh - 2);
        }
      }
    } else {                                                 // plus d'instants que de pixels : la pire marge de chaque colonne
      const cols = Math.ceil(pw), worst = new Float64Array(cols * n).fill(Infinity);
      for (let j = 0; j < times.length; j++) {
        const ca = Math.max(0, Math.floor(X(avant(ja + j)) - L)), cb = Math.min(cols - 1, Math.max(ca, Math.ceil(X(times[j]) - L) - 1));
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
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = `600 11px ${font}`;
    for (let i = 0; i < n; i++) {
      const y = T0 + i * rh + rh / 2;
      g.fillStyle = acol(i); g.beginPath(); g.roundRect ? g.roundRect(8, y - 9, 22, 18, 4) : g.rect(8, y - 9, 22, 18); g.fill();
      g.fillStyle = "#fff"; g.fillText(NAMES[i], 19, y + 0.5);
    }
    // axe du temps et instant courant
    g.fillStyle = Charts.css("--muted"); g.font = `11px ${font}`; g.textBaseline = "top";
    if (fin) g.fillText(`t = ${t}`, L + pw / 2, T0 + n * rh + 7);
    else {
      const xs = Math.max(1, Math.round(niceStep(x1 - x0, Math.max(2, Math.floor(pw / 80)))));
      for (let u = Math.ceil(x0 / xs) * xs; u <= x1; u += xs) { g.fillText(String(u), X(u), T0 + n * rh + 7); g.fillRect(Math.round(X(u)), T0 + n * rh, 1, 4); }
      const x = X(t);
      if (x >= L - 1 && x <= L + pw + 1) { g.strokeStyle = Charts.css("--fg"); g.lineWidth = 2; g.beginPath(); g.moveTo(x, T0 - 2); g.lineTo(x, T0 + n * rh + 2); g.stroke(); }
    }
    // légende : de la pire violation à la plus grande marge, le 0 à sa place
    const gr = gradient(sc, P), bar = $("eqbar"), zero = $("eqbarzero"), hb = bar.clientHeight;
    F = { L, T0, pw, rh, n, x0, x1, X, times, k, M, fin, t, sc, gr };
    if (bar._bg !== gr.bg) { bar.style.background = bar._bg = gr.bg; }
    $("eqbarneg").textContent = fmt(sc.min); $("eqbarpos").textContent = fmt(sc.max);
    bar.parentElement.querySelector("span.lo").style.visibility = sc.min < 0 ? "" : "hidden";   // aucune violation : pas de « violée »
    bar.parentElement.querySelector("span.hi").style.visibility = sc.max > 0 ? "" : "hidden";
    zero.hidden = gr.z === null || gr.z * hb < 16 || (1 - gr.z) * hb < 16;   // sinon il chevaucherait une borne
    if (!zero.hidden) zero.style.bottom = `${(100 * gr.z).toFixed(2)}%`;
    if (hovF) renderTipF();
  }
  /** Instants évalués couverts par l'abscisse px (une case, ou plusieurs dans une colonne de pixels) */
  function instantsSous(px) {
    const { L, pw, x0, x1, times } = F, ta = x0 + (px - L) / pw * (x1 - x0), tb = x0 + (px + 1 - L) / pw * (x1 - x0);
    let lo = 0, hi = times.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (times[mid] < ta) lo = mid + 1; else hi = mid; }
    const out = [];
    for (let j = lo; j < times.length && (times[j] <= tb || !out.length); j++) out.push(times[j]);
    return out;
  }
  function renderTipF() {
    const el = tip($("c-eqfrise"));
    if (!F || !hovF) { el.hidden = true; return; }
    const { x, y } = hovF, i = Math.floor((y - F.T0) / F.rh);
    if (x < F.L || x > F.L + F.pw || i < 0 || i >= F.n || !F.times.length) { el.hidden = true; hovF.t = null; return; }
    const L = F.fin ? F.times : instantsSous(x), k = F.k, n = F.n;
    if (!L.length) { el.hidden = true; hovF.t = null; return; }
    let tw = L[0];
    for (const u of L) if (F.M[u * n + i] < F.M[tw * n + i]) tw = u;
    hovF.t = tw;
    const m = F.M[tw * n + i], v = E.violee(k, m), jp = E.PAIRES.includes(k) ? echelle().res.jpire[k][tw * n + i] : -1;
    const span = L.length > 1 ? `<div class="muted">${tr("eq_tip_span", { a: L[0], b: L[L.length - 1] })}</div>` : "";
    el.innerHTML = `<b><span class="sw" style="background:${avar(i)}"></span>${esc(aname(i))} · ${biens(tw)}</b>${span}` +
      `<div class="${v ? "minus" : "on"}">${NOMS[k]} : ${tr(v ? "eq_viol" : "eq_resp")}<span class="v">${fmt(m)}</span></div>` +
      (jp >= 0 ? `<div>${tr("eq_tip_env", { j: esc(aname(jp)) })}</div>` : "") +
      (F.fin ? "" : `<div class="muted">${tr("eq_tip_click")}</div>`);
    placeTip(el, $("c-eqfrise"), x, y);
  }

  /* =============================================================================
     2. Tableau de synthèse à l'instant t : notion × échelle
     ============================================================================= */
  function renderSynthese() {
    const n = C.traj.n, t = tCur, K = E.notionsPour(st.val), pct = f => (Number.isFinite(f) ? fmt(100 * f) + " %" : "—");
    const Sp = E.syntheseJusqua(C.ipre, t), Sf = E.syntheseJusqua(C.ifen, t);
    const ou = (s, fen) => (s.agent < 0 ? "" : ` <span class="muted">(${esc(aname(s.agent))}, ${fen ? `[${s.t - C.win}, ${s.t})` : `t = ${s.t}`})</span>`);
    const cell = (k, s, fen) => `<td class="${s.viol ? "viol" : "okc"}">${pct(s.frac)}</td><td class="${E.violee(k, s.pire) ? "viol" : ""}">${Number.isFinite(s.pire) ? fmt(s.pire) : "—"}${ou(s, fen)}</td>`;
    const H = tr("eq_syn_cols").map(c => c.replace("{w}", C.win).replace("{T}", t));
    let h = `<thead><tr><th rowspan="2">${H[0]}</th><th colspan="2">${H[1]}</th><th colspan="2">${H[2]}</th><th colspan="2">${H[3]}</th></tr>` +
      `<tr><th>${H[4]}</th><th>${H[5]}</th><th>${H[4]}</th><th>${H[5]}</th><th>${H[6]}</th><th>${H[7]}</th></tr></thead><tbody>`;
    for (const k of K) {
      let fm = Infinity, fi = -1;
      if (t >= 1) for (let i = 0; i < n; i++) { const m = C.pre.m[k][t * n + i]; if (m < fm) { fm = m; fi = i; } }
      const fv = fi >= 0 && E.violee(k, fm);
      const statut = fi < 0 ? `<td class="okc">—</td><td></td>` : `<td class="${fv ? "viol" : "okc"}">${fv ? "✗ " + tr("eq_viol") : "✓ " + tr("eq_resp")}</td>` +
        `<td class="${fv ? "viol" : ""}">${fmt(fm)} <span class="muted">(${esc(aname(fi))})</span></td>`;
      h += `<tr data-notion="${k}" class="${k === st.notion ? "sel" : ""}" tabindex="0"><td><b>${NOMS[k]}</b></td>${cell(k, Sp[k], false)}${cell(k, Sf[k], true)}${statut}</tr>`;
    }
    $("eqsyn").innerHTML = h + "</tbody>";
    $("eqsyntitle").textContent = tr("eq_syn_title", { val: tr("eq_val_" + st.val).toLowerCase(), u: unite() });
    $("eqsynnote").textContent = C.pas > 1 ? tr("eq_syn_pas", { w: C.win, p: C.pas }) : "";
    $("eqsyn").querySelectorAll("tr[data-notion]").forEach(r => {
      const pick = () => choisirNotion(r.dataset.notion);
      r.addEventListener("click", pick);
      r.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    });
  }

  /* =============================================================================
     3. Matrice d'envie à l'instant t : M[i][j] = v_i(B_j) − v_i(B_i)
     ============================================================================= */
  function renderMatrice() {
    const n = C.traj.n, t = tCur, fen = st.echelle === "fenetre", a = fen ? Math.max(0, t - C.win) : 0;
    // préfixe : les valeurs gardées par le calcul (sans rejeu) ; fenêtre : rejeu des seuls biens de [a, t)
    const env = t < 1 ? Array.from({ length: n }, () => Array(n).fill(0)) : fen ? E.instant(C.traj, st.val, C.w, a, t).envie : E.envie(C.pre, t);
    const P = palette();
    let mx = 0; for (const row of env) for (const v of row) mx = Math.max(mx, Math.abs(v));
    const sc = { neg: mx || 1, pos: mx || 1 };
    let h = `<thead><tr><th class="corner">${tr("eq_mat_corner")}</th>${Array.from({ length: n }, (_, j) => `<th>${chipName(j)}</th>`).join("")}</tr></thead><tbody>`;
    for (let i = 0; i < n; i++) {
      h += `<tr data-agent="${i}"><th>${chipName(i)}</th>`;
      for (let j = 0; j < n; j++) {
        const v = env[i][j];
        if (i === j) { h += `<td class="diag">—</td>`; continue; }
        const bg = couleur(-v, "ef", sc, P, 0.55), lab = tr(v > E.EPS ? "eq_mat_env" : "eq_mat_noenv", { i: esc(aname(i)), j: esc(aname(j)) });
        h += `<td style="background:${bg}" title="${lab}">${fmt(v)}</td>`;
      }
      h += "</tr>";
    }
    $("eqmat").innerHTML = h + "</tbody>";
    $("eqmat").title = plain(tr(st.val === "delai" ? "eq_mat_hint_c" : "eq_mat_hint_v"));
    $("eqmattitle").textContent = tr("eq_mat_title", { t });
    $("eqmatwhere").textContent = fen ? tr("eq_mat_fen", { a, t }) : tr("eq_mat_pref", { t });
  }

  /* =============================================================================
     4. Marge minimale en fonction de la taille de fenêtre w, sur [0, t] (axe logarithmique)
     ============================================================================= */
  let G = null;
  const serieCol = k => Charts.css("--eqs" + (E.NOTIONS.indexOf(k) + 1));
  /** Points de la courbe à l'instant t : les tailles w ≤ t, chacune avec sa synthèse jusqu'à t */
  const pointsCourbe = t => C.courbe.filter(d => d.win <= t).map(d => ({ win: d.win, pas: d.pas, syn: E.syntheseJusqua(d.idx, t) }))
    .filter(d => d.syn.wprop.nb > 0);
  function drawCourbe() {
    const cv = $("c-eqcourbe"), [g, W, H] = setup(cv), K = E.notionsPour(st.val), T = tCur, D = pointsCourbe(T);
    const L = 52, R = 70, T0 = 12, B = 34, pw = W - L - R, ph = H - T0 - B;
    G = null;
    if (pw < 40 || ph < 40 || T < 2 || !D.length) return;
    let lo = 0, hi = 0;
    for (const d of D) for (const k of K) { const v = d.syn[k].pire; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    const span = hi - lo || 1; lo -= 0.08 * span; hi += 0.08 * span;
    const lw = Math.log(Math.max(2, T)), X = w => L + Math.log(w) / lw * pw, Y = v => T0 + (1 - (v - lo) / (hi - lo)) * ph;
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
      g.strokeStyle = Charts.css("--muted"); g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(st.w), T0); g.lineTo(X(st.w), T0 + ph); g.stroke(); g.setLineDash([]);
    }
    // courbes : la notion choisie au premier plan
    const ordre = [...K.filter(k => k !== st.notion), st.notion].filter(k => K.includes(k)), ends = [];
    for (const k of ordre) {
      const col = serieCol(k), sel = k === st.notion, Q = D.filter(d => Number.isFinite(d.syn[k].pire));
      if (!Q.length) continue;
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = sel ? 3 : 2; g.lineJoin = "round"; g.globalAlpha = sel ? 1 : 0.75;
      g.beginPath(); Q.forEach((d, j) => { const x = X(d.win), y = Y(d.syn[k].pire); j ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
      for (const d of Q) { g.beginPath(); g.arc(X(d.win), Y(d.syn[k].pire), sel ? 4.5 : 4, 0, 7); g.fill(); g.strokeStyle = Charts.css("--panel"); g.lineWidth = 1.5; g.stroke(); }
      g.globalAlpha = 1;
      const last = Q[Q.length - 1]; ends.push({ k, y: Y(last.syn[k].pire) });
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
    if (hovC) renderTipC();
  }
  function renderLegendeCourbe() {
    const K = E.notionsPour(st.val), D = C.courbe, T = tCur;
    $("eqlegend").innerHTML = K.map(k => `<button type="button" data-notion="${k}" class="${k === st.notion ? "on" : ""}" aria-pressed="${k === st.notion}"><i style="background:${serieCol(k)}"></i>${NOMS[k]}</button>`).join("");
    $("eqlegend").querySelectorAll("button").forEach(b => b.addEventListener("click", () => choisirNotion(b.dataset.notion)));
    $("eqcourbecalc").textContent = D.length < C.tailles.length ? tr("eq_courbe_calc", { k: D.length, n: C.tailles.length }) : "";
    const smp = D.filter(d => d.pas > 1 && d.win <= T);
    $("eqcourbesample").textContent = smp.length ? tr("eq_courbe_sample", { w: smp[0].win, p: Math.max(...smp.map(d => d.pas)) }) : "";
  }
  function renderTipC() {
    const cv = $("c-eqcourbe"), el = tip(cv);
    if (!G || !hovC || hovC.x < G.L - 10 || hovC.x > G.L + G.pw + 10) { el.hidden = true; if (hovC) hovC.d = null; return; }
    let best = null, bd = Infinity;
    for (const d of G.D) { const dd = Math.abs(G.X(d.win) - hovC.x); if (dd < bd) { bd = dd; best = d; } }
    hovC.d = best;
    const rows = G.K.map(k => ({ k, s: best.syn[k] })).filter(r => Number.isFinite(r.s.pire)).sort((a, b) => a.s.pire - b.s.pire);
    el.innerHTML = `<b>w = ${best.win}</b>` + (best.pas > 1 ? ` <span class="muted">· ${tr("eq_tip_pas", { p: best.pas })}</span>` : "") +
      rows.map(({ k, s }) => `<div class="${k === st.notion ? "on" : ""}"><i class="key" style="background:${serieCol(k)}"></i>${NOMS[k]}` +
        `<span class="v ${E.violee(k, s.pire) ? "minus" : ""}">${fmt(s.pire)}</span><span class="muted pct">${fmt(100 * s.frac)} %</span></div>`).join("") +
      `<div class="muted">${tr("eq_tip_setw")}</div>`;
    placeTip(el, cv, G.X(best.win), hovC.y);
  }

  /* =============================================================================
     Réglages (carte du haut)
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
  function renderDroits() {
    const n = sim.n, w = C && C.sim === sim ? C.w : droitsCourants(n), contrat = st.droits === "contrat";
    $("eqdroits").value = st.droits;
    $("eqdroits").title = plain(tr("eq_droits_hint_" + st.droits));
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
  function renderControls() {
    notionOk();
    const K = E.notionsPour(st.val);
    $("eqval").value = st.val;
    tex($("eqvaltex"), VAL_TEX[st.val]); $("eqvalbox").title = plain(tr("eq_val_hint_" + st.val));
    $("eqnotion").querySelectorAll("option").forEach(o => { o.disabled = !K.includes(o.value); o.title = o.disabled ? tr("eq_quota_only") : ""; });
    $("eqnotion").value = st.notion;
    tex($("eqnotiontex"), NOTION_TEX[st.notion]);
    $("eqnotionbox").title = plain(tr("eq_def_" + st.notion) + (st.val === "delai" && st.notion !== "ef" ? " " + tr("eq_def_delai") : ""));
    $("eqech").querySelectorAll("button").forEach(b => { b.setAttribute("aria-pressed", b.dataset.v === st.echelle); b.title = plain(tr("eq_ech_hint_" + b.dataset.v)); });
    $("eqw").value = st.w; $("eqw").max = MAX_T;
    $("eqwbox").classList.toggle("dim", st.echelle !== "fenetre");
    $("eqfrisetitle").innerHTML = tr("eq_frise_title", { notion: NOMS[st.notion], val: tr("eq_val_" + st.val).toLowerCase() });
  }
  function renderStatus() {
    if (!C) return;
    const L = [];                                         // seulement les avertissements ; rien sinon
    if (C.pas > 1) L.push(tr("eq_status_pas", { w: C.win, p: C.pas }));
    if (Math.floor(tc) > MAX_T) L.push(tr("eq_cap", { max: MAX_T }));
    $("eqstatus").textContent = L.join(" ");
  }
  function flash(html, id) {
    const m = $(id); m.innerHTML = html; m.hidden = false;
    clearTimeout(m._t); m._t = setTimeout(() => { m.hidden = true; }, 6000);
  }

  /* ---------- Mises à jour ---------- */
  /** Synthèse, matrice, courbe et état, à l'instant tCur */
  function renderViews() {
    renderSynthese(); renderMatrice(); drawCourbe(); renderLegendeCourbe(); renderStatus();
    viewsT = tCur; viewsAt = performance.now(); viewsStale = false;
  }
  function renderAll() {
    if (!visible() || !C || C.sim !== sim) return;
    renderControls(); renderDroits(); drawFrise(); renderViews();
  }
  /** Après un changement de réglage qui touche aux calculs : même horizon */
  function changed() { save(); calcule(C && C.sim === sim ? C.T : horizon(tCur)); renderAll(); }
  function choisirNotion(k) { st.notion = k; save(); renderControls(); drawFrise(); renderViews(); }
  /**
   * Une image de la lecture (appelée par le rendu d'app.js quand l'onglet est ouvert) : frise à chaque image ;
   * synthèse, matrice et courbe quand l'instant entier change, au plus 4 fois par seconde pendant la lecture.
   * Renvoie vrai s'il reste une mise à jour à faire (une autre image est alors demandée).
   */
  function frame(t, live) {
    if (!visible()) return false;
    tCur = Math.min(MAX_T, Math.max(0, Math.floor(t)));
    if (!pret(tCur)) return false;
    drawFrise();
    if (viewsStale || tCur !== viewsT) {
      if (!live || performance.now() - viewsAt > VIEWS_MS) renderViews();
      else { drawCourbe(); return true; }
    } else drawCourbe();
    return false;
  }
  /** L'onglet devient visible : recalcule si la simulation a changé */
  function show() {
    if (st.droits === "contrat" && !E.contratValide(st.contrat, sim.n)) st.contrat = null;
    clearTimeout(recalc); recalc = 0;
    if (C && C.sim !== sim) C = null;
    tCur = Math.min(MAX_T, Math.max(0, Math.floor(tc)));
    pret(tCur); renderAll();
  }
  /** Textes de l'onglet (langue) */
  function renderStatic() {
    const o = tr("eq_droits_opts");
    $("eqdroits").innerHTML = E.DROITS.map(k => `<option value="${k}">${o[k]}</option>`).join("");
    $("eqdroits").value = st.droits;
    renderAll();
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
    out.toBlob(b => download(`${name}_${stamp()}_t${tCur}.png`, b), "image/png");
  }

  /** PNG de la frise, avec sa légende à droite (barre proportionnelle, bornes, 0 et libellés, comme à l'écran) */
  function exportFrise() {
    const cv = $("c-eqfrise"), dpr = window.devicePixelRatio || 1, Wc = cv.width / dpr, Hc = cv.height / dpr, head = 34;
    const title = `${$("eqfrisetitle").textContent} · ${tr("eq_ech_" + st.echelle)}${st.echelle === "fenetre" ? " w = " + C.win : ""}`;
    if (!F) { exportPng("c-eqfrise", title, "equite_frise"); return; }
    const font = Charts.css("--font"), g0 = document.createElement("canvas").getContext("2d");
    g0.font = `600 12px ${font}`;
    const vmax = fmt(F.sc.max), vmin = fmt(F.sc.min), wv = Math.max(g0.measureText(vmax).width, g0.measureText(vmin).width, g0.measureText("0").width);
    g0.font = `12px ${font}`;
    const wl = Math.max(g0.measureText(tr("eq_resp")).width, g0.measureText(tr("eq_viol")).width);
    const legW = Math.ceil(14 + 10 + 6 + wv + 6 + wl + 12), out = document.createElement("canvas");
    out.width = Math.round((Wc + legW) * dpr); out.height = Math.round((Hc + head) * dpr);
    const g = out.getContext("2d");
    g.scale(dpr, dpr);
    g.fillStyle = Charts.css("--panel"); g.fillRect(0, 0, Wc + legW, Hc + head);
    g.fillStyle = Charts.css("--fg"); g.font = `600 14px ${font}`; g.textBaseline = "top"; g.fillText(title, 12, 10);
    g.drawImage(cv, 0, head, Wc, Hc);
    // barre : même hauteur que les lignes d'agents
    const x = Wc + 14, top = head + F.T0 + 1, h = F.n * F.rh - 2, lg = g.createLinearGradient(0, top + h, 0, top);
    for (const s of F.gr.stops) lg.addColorStop(Math.min(1, Math.max(0, s.p)), s.c);
    g.beginPath(); g.roundRect ? g.roundRect(x, top, 10, h, 5) : g.rect(x, top, 10, h);
    g.fillStyle = lg; g.fill(); g.strokeStyle = Charts.css("--line"); g.lineWidth = 1; g.stroke();
    const xv = x + 16, xl = xv + wv + 6, vis = { hi: F.sc.max > 0, lo: F.sc.min < 0 };
    g.textBaseline = "top"; g.font = `600 12px ${font}`; g.fillStyle = Charts.css("--fg"); g.fillText(vmax, xv, top);
    g.textBaseline = "bottom"; g.fillText(vmin, xv, top + h);
    g.font = `12px ${font}`; g.fillStyle = Charts.css("--muted");
    if (vis.hi) { g.textBaseline = "top"; g.fillText(tr("eq_resp"), xl, top); }
    if (vis.lo) { g.textBaseline = "bottom"; g.fillText(tr("eq_viol"), xl, top + h); }
    if (F.gr.z !== null && F.gr.z * h >= 16 && (1 - F.gr.z) * h >= 16) {      // le 0, s'il ne chevauche pas une borne
      const y = top + (1 - F.gr.z) * h;
      g.fillStyle = Charts.css("--fg"); g.fillRect(x - 2, y - 1, 14, 2);
      g.textBaseline = "middle"; g.font = `12px ${font}`; g.fillText("0", xv, y);
    }
    out.toBlob(b => download(`equite_frise_${stamp()}_t${tCur}.png`, b), "image/png");
  }

  function init() {
    load();
    $("eqval").addEventListener("change", e => { st.val = e.target.value; notionOk(); changed(); });
    $("eqnotion").addEventListener("change", e => choisirNotion(e.target.value));
    $("eqech").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; st.echelle = b.dataset.v; save(); renderControls(); drawFrise(); renderViews(); });
    $("eqdroits").addEventListener("change", e => { st.droits = e.target.value; changed(); });
    $("eqw").addEventListener("change", e => {
      const v = Number(e.target.value);
      if (!Number.isInteger(v) || v < 1) { e.target.value = st.w; return; }
      st.w = Math.min(MAX_T, v); e.target.value = st.w;
      if (st.echelle !== "fenetre") st.echelle = "fenetre";
      changed();
    });
    $("eqw").addEventListener("keydown", e => { if (e.key === "Enter") e.target.blur(); });
    // frise : survol, et clic pour aller à cet instant
    const fr = $("c-eqfrise");
    fr.addEventListener("pointermove", e => { const r = fr.getBoundingClientRect(); hovF = { x: e.clientX - r.left, y: e.clientY - r.top }; renderTipF(); });
    fr.addEventListener("pointerleave", () => { hovF = null; tip(fr).hidden = true; });
    fr.addEventListener("click", () => { if (hovF && hovF.t && st.echelle !== "final") jump(hovF.t); });
    // courbe : survol, et clic pour choisir cette taille de fenêtre
    const cc = $("c-eqcourbe");
    cc.addEventListener("pointermove", e => { const r = cc.getBoundingClientRect(); hovC = { x: e.clientX - r.left, y: e.clientY - r.top }; drawCourbe(); });
    cc.addEventListener("pointerleave", () => { hovC = null; tip(cc).hidden = true; drawCourbe(); });
    cc.addEventListener("click", () => { if (hovC && hovC.d) { st.w = hovC.d.win; st.echelle = "fenetre"; changed(); } });
    $("eqpngfrise").addEventListener("click", exportFrise);
    $("eqpngcourbe").addEventListener("click", () => exportPng("c-eqcourbe", `${tr("eq_courbe_title")} · ${tr("eq_val_" + st.val)} · t = ${tCur}`, "equite_marge_w"));
  }

  return { init, show, frame, renderStatic, get state() { return st; }, get calc() { return C; } };
})();
