/* =============================================================================
   Onglet « Campagne » : choix du préréglage (référence, C1, C2) ou import d'un JSON, case « essai », Lancer (dans
   un Web Worker, avec progression, temps restant et Annuler), puis les figures en grille ou la page « Résumé » (un
   tableau par couple), et Télécharger (une archive .zip : brut.csv, synthese.csv, analyse.csv, epsilon.csv s'il y
   a un indicateur ε, campagne.json, figures/*.svg et *.png). Le calcul est celui de campagne.js, le même
   que la ligne de commande (experiences/campagne.js). Avant de lancer, une instance de chaque expérience est
   mesurée et le temps total estimé.
   ============================================================================= */
"use strict";

const CampagneUI = (() => {
  const C = Campagne, F = CampagneFigures;
  const STORE = "convivium-simulateur-campagne-v1";
  const st = { choix: "reference", essai: true, importe: null, vue: "figures" };   // importe : { nom, o } (le JSON importé, valide)
  const PRESETS = [["reference", "cp_ref"], ["c1", "cp_c1"], ["c2", "cp_c2"]];
  let camp = null;                       // campagne choisie (normalisée par Campagne.lire)
  let estimation = null;                 // { cle, parInstance, total, n } ou { cle, calcul: true }
  let run = null;                        // calcul en cours : { t0, fait, total, camp, essai }
  let res = null;                        // dernier résultat : { r (Campagne.executeur().resultats()), camp, essai, date, ms, figs, lang }
  let wCalc = null, wEst = null, url = null;
  const visible = () => state.tab === "camp";
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  /** Durée lisible : « 120 ms », « 9 s », « 1 min 37 s » */
  function duree(ms) {
    if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`;
    const s = Math.round(ms / 1000);
    return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
  }
  const cleEst = () => JSON.stringify([st.choix, st.choix === "importe" && st.importe ? st.importe.o : null, st.essai]);

  function load() {
    try {
      const o = JSON.parse(localStorage.getItem(STORE));
      if (o && typeof o === "object") {
        st.essai = o.essai !== false;
        if (PRESETS.some(p => p[0] === o.choix)) st.choix = o.choix;
        if (o.vue === "resume") st.vue = "resume";
        if (o.importe && o.importe.o && C.lire(o.importe.o).camp) { st.importe = { nom: String(o.importe.nom || ""), o: o.importe.o }; if (o.choix === "importe") st.choix = "importe"; }
      }
    } catch (e) { /* rien de sauvegardé */ }
  }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(st)); } catch (e) { /* stockage indisponible ou plein */ } }
  function choisir() {
    const L = C.lire(st.choix === "importe" && st.importe ? st.importe.o : C.PRESETS[st.choix] || C.REFERENCE);
    camp = L.camp || null;
  }

  /* ---------- Web Worker ---------- */
  /** Code du Worker (autonome : il ne voit que Campagne et self) */
  function codeTravailleur() {
    self.onmessage = e => {
      const d = e.data;
      try {
        if (d.type === "estimer") { self.postMessage({ type: "estimation", cle: d.cle, ...Campagne.estimer(d.camp, d.essai, () => performance.now()) }); return; }
        if (d.type === "lancer") {
          const X = Campagne.executeur(d.camp, d.essai);
          let t = 0;
          while (X.fait < X.total) {
            X.suivant();
            const n = performance.now();
            if (n - t > 150) { t = n; self.postMessage({ type: "progres", fait: X.fait, total: X.total }); }
          }
          self.postMessage({ type: "fin", res: X.resultats() });
        }
      } catch (err) { self.postMessage({ type: "erreur", message: String((err && err.message) || err) }); }
    };
  }
  let workerOk = typeof Worker === "function" && typeof Blob === "function";
  function travailleur(recu) {
    if (!workerOk) return null;
    try {
      if (!url) {
        const src = `"use strict";\nconst Model = { mulberry: ${Model.mulberry.toString()} };\n${tachesModule.toString()}\nconst Taches = tachesModule();\n` +
          `${campagneModule.toString()}\nconst Campagne = campagneModule();\n(${codeTravailleur.toString()})();\n`;
        url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
      }
      const w = new Worker(url);
      w.onmessage = e => recu(e.data);
      w.onerror = e => { e.preventDefault(); recu({ type: "erreur", message: e.message || "Worker" }); };
      return w;
    } catch (e) { workerOk = false; return null; }
  }
  const stop = w => { if (w) w.terminate(); return null; };

  /* ---------- Estimation (avant de lancer) ---------- */
  function estimer() {
    if (!camp || run) return;
    const cle = cleEst();
    if (estimation && estimation.cle === cle) return;
    wEst = stop(wEst);
    estimation = { cle, calcul: true, n: C.plan(camp, st.essai).length };
    const w = travailleur(d => {
      if (d.type === "estimation" && d.cle === cle) { estimation = d; wEst = stop(wEst); renderEtat(); }
      else if (d.type === "erreur") { estimation = { cle, n: estimation.n }; wEst = stop(wEst); renderEtat(); }
    });
    if (w) { wEst = w; w.postMessage({ type: "estimer", cle, camp, essai: st.essai }); }
    else setTimeout(() => { if (cleEst() === cle) { estimation = { cle, ...C.estimer(camp, st.essai, () => performance.now()) }; renderEtat(); } }, 30);
    renderEtat();
  }

  /* ---------- Lancer, annuler ---------- */
  function lancer() {
    if (!camp || run) return;
    if (wEst) { wEst = stop(wEst); estimation = null; }     // estimation interrompue : refaite après le calcul
    const r0 = { t0: performance.now(), fait: 0, total: C.plan(camp, st.essai).length, camp, essai: st.essai };
    run = r0;
    const fin = r => {
      if (run !== r0) return;
      const ms = performance.now() - r0.t0;
      res = { r, camp: r0.camp, essai: r0.essai, date: new Date(), ms, figs: null, lang: null };
      run = null; wCalc = stop(wCalc);
      estimer(); renderEtat(); renderFigures();
    };
    const w = travailleur(d => {
      if (run !== r0) return;
      if (d.type === "progres") { r0.fait = d.fait; renderProgres(); }
      else if (d.type === "fin") fin(d.res);
      else if (d.type === "erreur") { run = null; wCalc = stop(wCalc); msg(esc(d.message)); estimer(); renderEtat(); }
    });
    if (w) { wCalc = w; w.postMessage({ type: "lancer", camp, essai: st.essai }); }
    else {                                                   // sans Worker : par tranches de 40 ms, sur la page
      const X = C.executeur(camp, st.essai);
      const tranche = () => {
        if (run !== r0) return;
        const t = performance.now();
        while (X.fait < X.total && performance.now() - t < 40) X.suivant();
        r0.fait = X.fait; renderProgres();
        if (X.fait < X.total) setTimeout(tranche, 0); else fin(X.resultats());
      };
      setTimeout(tranche, 0);
    }
    msg(""); renderEtat();
  }
  function annuler() { run = null; wCalc = stop(wCalc); estimer(); renderEtat(); }

  /* ---------- Archive ---------- */
  /** PNG (octets) d'une figure SVG, rendue par le navigateur à l'échelle 2 */
  function png(svg) {
    return new Promise((ok, ko) => {
      const [, w, h] = svg.match(/width="(\d+)" height="(\d+)"/).map(Number), u = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas"); c.width = 2 * w; c.height = 2 * h;
        const g = c.getContext("2d"); g.scale(2, 2); g.drawImage(img, 0, 0, w, h); URL.revokeObjectURL(u);
        c.toBlob(b => (b ? b.arrayBuffer().then(a => ok(new Uint8Array(a)), ko) : ko(new Error("png"))), "image/png");
      };
      img.onerror = () => { URL.revokeObjectURL(u); ko(new Error("svg")); };
      img.src = u;
    });
  }
  const empreinteCode = () => C.empreinteCode([Model.mulberry.toString(), tachesModule.toString(), campagneModule.toString()]);
  /** Fichiers de l'archive : [{ nom, donnees }] (les PNG en dernier, rendus un par un) */
  async function fichiers(avecPng = true) {
    const R = res, desc = C.descriptif(R.camp, { date: R.date.toISOString(), git: null, code: empreinteCode(), essai: R.essai });
    desc.execution = { environnement: "navigateur", duree_ms: Math.round(R.ms), instances: R.r.n, instances_calculees: R.r.uniques };
    const L = [{ nom: "brut.csv", donnees: R.r.brut }, { nom: "synthese.csv", donnees: R.r.synthese }, { nom: "analyse.csv", donnees: R.r.analyse },
      ...(R.r.epsilon ? [{ nom: "epsilon.csv", donnees: R.r.epsilon }] : []), { nom: "campagne.json", donnees: C.texteJSON(desc) + "\n" }];
    const figs = F.figures(R.r.agregats, { lang: state.lang, nGraines: nGraines(R) });
    for (const f of figs) L.push({ nom: `figures/${f.nom}.svg`, donnees: f.svg });
    if (avecPng) for (const f of figs) L.push({ nom: `figures/${f.nom}.png`, donnees: await png(f.svg) });
    return L;
  }
  async function telecharger() {
    if (!res) return;
    const b = $("cpdl"); b.disabled = true; $("cpprogt").textContent = tr("cp_prep");
    try {
      const L = await fichiers(true), d = res.date, z = n => String(n).padStart(2, "0");
      download(`campagne-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}.zip`, new Blob([C.zip(L, d)], { type: "application/zip" }));
    } catch (e) { msg(esc(String(e && e.message || e))); }
    b.disabled = false; renderEtat();
  }

  /* ---------- Affichage ---------- */
  const nGraines = R => (R.essai ? Math.min(3, R.camp.graines.length) : R.camp.graines.length);
  function msg(h) { const m = $("cpmsg"); m.innerHTML = h; m.hidden = !h; }
  function renderChoix() {
    const s = $("cpchoix");
    s.innerHTML = PRESETS.map(([v, k]) => `<option value="${v}">${esc(tr(k))}</option>`).join("") + (st.importe ? `<option value="importe">${esc(st.importe.nom)}</option>` : "");
    s.value = st.choix;
    $("cpessai").checked = st.essai;
  }
  function renderEtat() {
    const enCours = !!run;
    $("cpgo").hidden = enCours; $("cpgo").disabled = !camp; $("cpstop").hidden = !enCours;
    $("cpdl").hidden = enCours || !res;
    $("cpchoix").disabled = enCours; $("cpimp").disabled = enCours; $("cpessai").disabled = enCours;
    const E = estimation;
    $("cpest").textContent = !camp || enCours ? "" : !E ? "" : E.calcul ? tr("cp_est_calc", { n: E.n })
      : E.total !== undefined ? tr("cp_est", { n: E.n, t: duree(E.parInstance), total: duree(E.total) }) : tr("cp_est_calc", { n: E.n });
    $("cpprog").hidden = !enCours && !res;
    renderProgres();
  }
  function renderProgres() {
    if (run) {
      const r = run, el = performance.now() - r.t0;
      $("cpbarre").value = r.total ? r.fait / r.total : 0;
      $("cpprogt").textContent = tr("cp_prog", { fait: r.fait, total: r.total, reste: r.fait ? duree((el / r.fait) * (r.total - r.fait)) : "…" });
    } else if (res) { $("cpbarre").value = 1; $("cpprogt").textContent = tr("cp_fini", { n: res.r.n, t: duree(res.ms) }); }
  }
  function renderFigures() {
    const box = $("cpfigs"), tab = $("cpresume"), vue = $("cpvue");
    vue.hidden = !res;
    vue.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === st.vue));
    if (!res) { box.innerHTML = ""; tab.innerHTML = ""; return; }
    box.hidden = st.vue !== "figures"; tab.hidden = st.vue !== "resume";
    if (st.vue === "resume") { tab.innerHTML = htmlResume(res); return; }
    if (res.lang !== state.lang) { res.figs = F.figures(res.r.agregats, { lang: state.lang, nGraines: nGraines(res) }); res.lang = state.lang; }
    box.innerHTML = res.figs.map(f => `<figure class="cpfig" data-nom="${esc(f.nom)}">${f.svg}</figure>`).join("");
  }
  /** Page « Résumé » : un tableau par couple ; lignes : expériences et niveaux ; médiane [q10 – q90] */
  function htmlResume(R) {
    const p = v => (Number.isFinite(v) ? `${Equite.format(100 * v, state.lang)} %` : "—");
    const cel = S => (S.n ? `${p(S.med)} <span class="cpq">[${p(S.q10)} – ${p(S.q90)}]</span>` : "—");
    const et = new Map(R.r.agregats.map(A => [A.id, F.etiquettesCases(A, state.lang)]));
    return C.resume(R.r.agregats).map(T => {
      let prec = "";
      const lignes = T.lignes.map(l => {
        const e = l.experience !== prec ? esc(l.experience) : ""; prec = l.experience;
        return `<tr${e ? ' class="cpnouv"' : ""}><th scope="row">${e}</th><td>${esc(et.get(l.experience)[l.k])}</td><td>${cel(l.gainMax)}</td><td>${cel(l.prix90)}</td><td>${cel(l.gainGratuit)}</td></tr>`;
      }).join("");
      return `<div class="card cptab"><h3>${esc(F.nomMesure(T.couple[0], state.lang))} × ${esc(F.nomMesure(T.couple[1], state.lang))}</h3>` +
        `<table><thead><tr><th scope="col">${esc(tr("cp_exp"))}</th><th scope="col">${esc(tr("cp_niveau"))}</th><th scope="col">${esc(tr("cp_gainmax"))}</th>` +
        `<th scope="col">${esc(tr("cp_prix90"))}</th><th scope="col">${esc(tr("cp_gratuit"))}</th></tr></thead><tbody>${lignes}</tbody></table></div>`;
    }).join("");
  }
  function renderAll() { renderChoix(); renderEtat(); renderFigures(); }
  function show() { if (camp) estimer(); renderAll(); }
  function renderStatic() { renderAll(); }

  /* ---------- Import ---------- */
  function importe(f) {
    const rd = new FileReader();
    rd.onload = () => {
      let o;
      try { o = JSON.parse(rd.result); } catch (e) { msg(esc(tr("cp_err_json", { f: f.name }))); return; }
      const L = C.lire(o);
      if (L.erreurs) { msg(`${esc(tr("cp_err"))} : ${L.erreurs.slice(0, 5).map(e => `<code>${esc(e.chemin || "—")}</code> ${esc(e.message)}`).join(" · ")}`); return; }
      msg("");
      st.importe = { nom: (typeof o.nom === "string" && o.nom.trim()) || f.name, o }; st.choix = "importe"; save();
      choisir(); estimation = null; estimer(); renderAll();
    };
    rd.readAsText(f);
  }

  function init() {
    load(); choisir();
    $("cpchoix").addEventListener("change", e => {
      const v = e.target.value;
      st.choix = v === "importe" && st.importe ? "importe" : PRESETS.some(p => p[0] === v) ? v : "reference"; save(); choisir(); msg(""); estimer(); renderEtat();
    });
    $("cpvue").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { st.vue = b.dataset.v === "resume" ? "resume" : "figures"; save(); renderFigures(); } });
    $("cpessai").addEventListener("change", e => { st.essai = e.target.checked; save(); estimer(); renderEtat(); });
    $("cpimp").addEventListener("click", () => $("cpfile").click());
    $("cpfile").addEventListener("change", e => { const f = e.target.files[0]; if (f) importe(f); e.target.value = ""; });
    $("cpgo").addEventListener("click", lancer);
    $("cpstop").addEventListener("click", annuler);
    $("cpdl").addEventListener("click", telecharger);
  }

  return { init, show, renderStatic, fichiers, empreinteCode, get state() { return st; }, get campagne() { return camp; },
    get estimation() { return estimation; }, get enCours() { return !!run; }, get resultats() { return res && res.r; }, get worker() { return workerOk; } };
})();
