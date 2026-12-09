/* =============================================================================
   Vues de l'onglet « Tâches », sur <canvas> ou en HTML, sans bibliothèque :
     - couleurs d'agent : les 8 teintes de la palette (--a0 … --a7) dans l'ordre fixe ; au-delà de 8 agents, codage
       composite teinte × marque (l'agent 8 reprend la teinte de A avec une rayure, l'agent 16 avec deux…), jamais une
       teinte inventée ;
     - Histo : petit histogramme (barres fines, écart de 2 px, infobulle au survol) ;
     - TableVirtuelle : liste de dizaines de milliers de lignes, seules les lignes visibles sont dans la page ;
     - Gantt : une ligne par machine, des blocs colorés par agent ; zoom (molette, boutons), déplacement (glisser),
       infobulle, mise en avant d'un agent.
   ============================================================================= */
"use strict";

const TachesVues = (() => {
  const css = n => Charts.css(n);
  /** Teinte de l'agent i (canvas) et sa marque (0 : aucune, 1 : une rayure, 2 : deux…) */
  const teinte = i => css("--a" + (i % 8));
  const marque = i => Math.floor(i / 8);
  /** Fond CSS d'une pastille d'agent : sa teinte, rayée de la couleur du fond selon sa marque */
  function fondAgent(i) {
    const k = marque(i), c = `var(--a${i % 8})`;
    if (!k) return c;
    const L = [];
    for (let q = 1; q <= k; q++) { const y = (100 * q) / (k + 1); L.push(`${c} ${y - 7}%`, `var(--panel) ${y - 7}% ${y + 7}%`, `${c} ${y + 7}%`); }
    return `linear-gradient(to bottom, ${c} 0%, ${L.join(", ")}, ${c} 100%)`;
  }
  /** Rayures (couleur du fond) d'un bloc d'agent de marque k, si le bloc est assez grand pour qu'on les voie */
  function rayures(g, x, y, w, h, k) {
    if (!k || w < 6 || h < 8) return;
    g.fillStyle = css("--panel");
    for (let q = 1; q <= k; q++) g.fillRect(x + 1, Math.round(y + (h * q) / (k + 1)) - 1, w - 2, 2);
  }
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
  /** Rectangle au bout supérieur arrondi (rayon r), carré à la base */
  function barre(g, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h));
    g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r); g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r); g.lineTo(x + w, y + h); g.closePath(); g.fill();
  }
  function bulle(cv) {
    let el = cv.parentElement.querySelector(".tip");
    if (!el) { el = document.createElement("div"); el.className = "tip"; el.hidden = true; cv.parentElement.appendChild(el); }
    return el;
  }
  function placeBulle(el, cv, x, y) {
    el.hidden = false;
    const bw = cv.parentElement.clientWidth, tw = el.offsetWidth, th = el.offsetHeight, bh = cv.parentElement.clientHeight;
    el.style.left = (x + 14 + tw > bw ? Math.max(0, x - 14 - tw) : x + 14) + "px";
    el.style.top = Math.max(0, Math.min(y - 12, bh - th)) + "px";
  }

  /* ---------------------------------------------------------------------------
     Histogramme. donnees = { barres: [{ n, tip (HTML de l'infobulle), agent (facultatif : teinte de l'agent) }],
     ticks: [{ k (position, en barres, de 0 à barres.length), s (texte) }], ymax facultatif, fmt }
     --------------------------------------------------------------------------- */
  class Histo {
    constructor(cv) {
      this.cv = cv; this.d = null; this.geo = null; this.tip = bulle(cv);
      cv.addEventListener("pointermove", e => { const r = cv.getBoundingClientRect(); this.survol(e.clientX - r.left, e.clientY - r.top); });
      cv.addEventListener("pointerleave", () => { this.tip.hidden = true; this.hov = -1; this.draw(); });
      this.hov = -1;
    }
    set(d) { this.d = d; this.draw(); }
    survol(x, y) {
      const G = this.geo; if (!G) return;
      const k = Math.floor((x - G.L) / G.slot);
      if (k < 0 || k >= this.d.barres.length || y < G.T - 4 || y > G.T + G.ph + 4) { this.tip.hidden = true; if (this.hov >= 0) { this.hov = -1; this.draw(); } return; }
      if (k !== this.hov) { this.hov = k; this.draw(); }
      this.tip.innerHTML = this.d.barres[k].tip;
      placeBulle(this.tip, this.cv, G.L + (k + 0.5) * G.slot, y);
    }
    draw() {
      const d = this.d; if (!d) return;
      const [g, W, H] = setup(this.cv), font = css("--font"), fs = 10;
      let ym = d.ymax || 0; for (const b of d.barres) if (b.n > ym) ym = b.n;
      if (!(ym > 0)) ym = 1;
      let st = niceStep(ym, 3); if (d.entier) st = Math.max(1, Math.ceil(st));
      const top = Math.ceil(ym / st) * st, f = d.fmt || String;
      g.font = `${fs}px ${font}`;
      let lw = 0; for (let v = 0; v <= top + 1e-9; v += st) lw = Math.max(lw, g.measureText(f(v)).width);
      const L = Math.ceil(lw) + 8, R = 6, T = 8, B = 18, pw = W - L - R, ph = H - T - B, nb = d.barres.length;
      if (pw < 20 || ph < 20 || !nb) { this.geo = null; return; }
      const Y = v => T + ph - (v / top) * ph, slot = pw / nb;
      g.lineWidth = 1; g.textAlign = "right"; g.textBaseline = "middle";
      for (let v = 0; v <= top + 1e-9; v += st) {
        g.strokeStyle = v === 0 ? css("--line-strong") : css("--grid");
        g.beginPath(); g.moveTo(L, Math.round(Y(v)) + 0.5); g.lineTo(L + pw, Math.round(Y(v)) + 0.5); g.stroke();
        g.fillStyle = css("--muted"); g.fillText(f(v), L - 4, Y(v));
      }
      const gap = slot >= 4 ? 2 : slot >= 2 ? 1 : 0, w = Math.max(0.6, Math.min(24, slot - gap));
      d.barres.forEach((b, k) => {
        if (!(b.n > 0)) return;
        const x = L + k * slot + (slot - w) / 2, y = Y(b.n), h = T + ph - y;
        g.globalAlpha = this.hov >= 0 && this.hov !== k ? 0.45 : 1;
        g.fillStyle = b.agent !== undefined ? teinte(b.agent) : b.muted ? css("--muted") : css("--accent");
        barre(g, x, y, w, Math.max(1, h), w >= 8 ? 4 : w / 2);
        if (b.agent !== undefined) rayures(g, x, y, w, h, marque(b.agent));
      });
      g.globalAlpha = 1;
      g.fillStyle = css("--muted"); g.textBaseline = "top";
      for (const t of d.ticks || []) { g.textAlign = t.k <= 0 ? "left" : t.k >= nb ? "right" : "center"; g.fillText(t.s, L + t.k * slot, T + ph + 4); }
      this.geo = { L, T, pw, ph, slot };
    }
  }

  /* ---------------------------------------------------------------------------
     Tableau virtualisé. colonnes : [{ id, titre (HTML), num (aligné à droite), tri (booléen) }] ; gabarit : la
     grille CSS des colonnes ; cellules(j) : HTML des cellules de la ligne j ; onTri(id) : clic sur un en-tête.
     Seules les lignes visibles (et quelques-unes autour) sont dans la page.
     --------------------------------------------------------------------------- */
  class TableVirtuelle {
    constructor(el, { colonnes, gabarit, cellules, onTri, hauteur = 30, lignesHTML }) {
      this.el = el; this.col = colonnes; this.h = hauteur; this.cellules = cellules; this.onTri = onTri; this.lignesHTML = lignesHTML;
      this.idx = new Int32Array(0); this.tri = null; this.sens = 1; this.libelle = "";
      el.classList.add("vt"); el.style.setProperty("--vt-cols", gabarit); el.setAttribute("role", "table");
      el.innerHTML = `<div class="vthead" role="row"></div><div class="vtview" tabindex="0"><div class="vtspace"></div><div class="vtrows" role="rowgroup"></div></div>`;
      this.head = el.querySelector(".vthead"); this.view = el.querySelector(".vtview"); this.space = el.querySelector(".vtspace"); this.rows = el.querySelector(".vtrows");
      this.view.addEventListener("scroll", () => this.rendu());
      this.head.addEventListener("click", e => { const b = e.target.closest("button[data-col]"); if (b && this.onTri) this.onTri(b.dataset.col); });
      this.entete();
    }
    setColonnes(c) { this.col = c; this.entete(); }
    entete() {
      this.head.innerHTML = this.col.map(c => {
        const s = this.tri === c.id ? (this.sens > 0 ? "ascending" : "descending") : "none";
        const fl = this.tri === c.id ? (this.sens > 0 ? " ▲" : " ▼") : "";
        return `<div role="columnheader" aria-sort="${s}" class="${c.num ? "num" : ""}">${c.tri ? `<button type="button" data-col="${c.id}">${c.titre}${fl}</button>` : c.titre}</div>`;
      }).join("");
    }
    /** Lignes à montrer (indices de tâches, dans l'ordre d'affichage) ; tri : colonne et sens affichés */
    set(idx, tri, sens) {
      this.idx = idx; this.tri = tri; this.sens = sens;
      this.el.setAttribute("aria-rowcount", String(idx.length + 1));
      this.space.style.height = idx.length * this.h + "px";
      this.entete(); this.rendu(true);
    }
    /** Fait défiler jusqu'à la ligne d'affichage k */
    montre(k) { const y = k * this.h; if (y < this.view.scrollTop || y + this.h > this.view.scrollTop + this.view.clientHeight) this.view.scrollTop = Math.max(0, y - this.view.clientHeight / 2); this.rendu(true); }
    rendu(force = false) {
      const H = this.view.clientHeight || 300, top = this.view.scrollTop, a = Math.max(0, Math.floor(top / this.h) - 8), b = Math.min(this.idx.length, Math.ceil((top + H) / this.h) + 8);
      if (!force && a === this.a && b === this.b) return;
      this.a = a; this.b = b;
      let html = "";
      for (let k = a; k < b; k++) html += this.lignesHTML ? this.lignesHTML(this.idx[k], k) : `<div class="vtrow" role="row" aria-rowindex="${k + 2}" data-j="${this.idx[k]}">${this.cellules(this.idx[k])}</div>`;
      this.rows.style.transform = `translateY(${a * this.h}px)`;
      this.rows.innerHTML = html;
    }
  }

  /* ---------------------------------------------------------------------------
     Diagramme de Gantt. donnees = { m, T, S, C, Mj, A (agent de chaque tâche), nom(i), tip(j) (HTML) }.
     Vue [t0, t1] ; molette : zoom autour du pointeur ; glisser : déplacer ; double-clic : tout voir.
     --------------------------------------------------------------------------- */
  class Gantt {
    constructor(cv, { fmt }) {
      this.cv = cv; this.fmt = fmt; this.d = null; this.v = null; this.agent = -1; this.tip = bulle(cv); this.drag = null; this.raf = 0; this.mouse = null;
      cv.addEventListener("wheel", e => {
        if (!this.d || !this.geo) return;
        e.preventDefault();
        const r = cv.getBoundingClientRect(), t = this.tx(e.clientX - r.left);
        this.zoom(Math.exp(Math.sign(e.deltaY) * Math.min(0.5, Math.abs(e.deltaY) / 300)), t);
      }, { passive: false });
      cv.addEventListener("pointerdown", e => { if (!this.d) return; this.drag = { x: e.clientX, t0: this.v.t0, t1: this.v.t1, moved: false }; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener("pointermove", e => {
        const r = cv.getBoundingClientRect(); this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
        if (this.drag && this.geo) {
          const dt = ((e.clientX - this.drag.x) / this.geo.pw) * (this.drag.t1 - this.drag.t0);
          if (Math.abs(e.clientX - this.drag.x) > 2) this.drag.moved = true;
          this.regle(this.drag.t0 - dt, this.drag.t1 - dt); this.tip.hidden = true; return;
        }
        this.survol();
      });
      cv.addEventListener("pointerup", e => { this.drag = null; try { cv.releasePointerCapture(e.pointerId); } catch (x) { /* déjà relâché */ } });
      cv.addEventListener("pointerleave", () => { this.mouse = null; this.tip.hidden = true; });
      cv.addEventListener("dblclick", () => this.tout());
    }
    /** Nouvelles données : on garde la vue si la durée totale n'a pas changé, sinon on montre tout */
    set(d) {
      const garde = this.d && this.v && this.d.T === d.T;
      this.d = d;
      // tâches de chaque machine, par date de début
      const parM = Array.from({ length: d.m }, () => []);
      for (let j = 0; j < d.S.length; j++) parM[d.Mj[j]].push(j);
      this.parM = parM.map(L => Int32Array.from(L).sort((x, y) => d.S[x] - d.S[y]));
      if (!garde) this.v = { t0: 0, t1: Math.max(1, d.T) };
      this.draw();
    }
    regle(t0, t1) {
      const T = Math.max(1, this.d.T), w = Math.min(T, Math.max(4, t1 - t0));
      t0 = Math.max(0, Math.min(T - w, t0));
      this.v = { t0, t1: t0 + w };
      this.draw();
    }
    zoom(f, t) { const v = this.v; if (t === undefined) t = (v.t0 + v.t1) / 2; this.regle(t - (t - v.t0) * f, t + (v.t1 - t) * f); }
    tout() { if (this.d) { this.v = { t0: 0, t1: Math.max(1, this.d.T) }; this.draw(); } }
    setAgent(i) { this.agent = i; this.draw(); }
    tx(px) { const G = this.geo; return this.v.t0 + ((px - G.L) / G.pw) * (this.v.t1 - this.v.t0); }
    /** Tâche sous le pointeur, ou −1 */
    cherche() {
      const G = this.geo, m = this.mouse; if (!G || !m || m.x < G.L || m.x > G.L + G.pw) return -1;
      const k = Math.floor((m.y - G.T) / G.rh); if (k < 0 || k >= this.d.m) return -1;
      const t = this.tx(m.x), L = this.parM[k], S = this.d.S, C = this.d.C, tol = (this.v.t1 - this.v.t0) / G.pw;   // un pixel
      let lo = 0, hi = L.length - 1, q = -1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (S[L[mid]] <= t + tol) { q = mid; lo = mid + 1; } else hi = mid - 1; }
      for (let r = q; r >= 0 && r >= q - 2; r--) { const j = L[r]; if (S[j] - tol <= t && t < C[j] + tol) return j; }
      return -1;
    }
    survol() {
      const j = this.cherche();
      if (j < 0) { this.tip.hidden = true; this.cv.style.cursor = this.d ? "grab" : ""; return; }
      this.cv.style.cursor = "default";
      this.tip.innerHTML = this.d.tip(j);
      placeBulle(this.tip, this.cv, this.mouse.x, this.mouse.y);
    }
    draw() {
      if (this.raf) return;
      this.raf = requestAnimationFrame(() => { this.raf = 0; this.dessine(); });
    }
    dessine() {
      const d = this.d; if (!d || !this.cv.parentElement.clientWidth) return;
      const [g, W, H] = setup(this.cv), font = css("--font"), fs = 11;
      const L = 40, R = 12, T = 6, B = 24, pw = W - L - R, ph = H - T - B, m = d.m, rh = ph / m;
      if (pw < 40 || ph < 10) return;
      const { t0, t1 } = this.v, X = t => L + ((t - t0) / (t1 - t0)) * pw;
      this.geo = { L, T, pw, ph, rh };
      // axe du temps et grille
      g.font = `${fs}px ${font}`; g.lineWidth = 1; g.textBaseline = "top"; g.textAlign = "center";
      const st = Math.max(1, niceStep(t1 - t0, Math.max(2, Math.floor(pw / 90))));
      for (let t = Math.ceil(t0 / st) * st; t <= t1 + 1e-9; t += st) {
        const x = Math.round(X(t)) + 0.5;
        g.strokeStyle = css("--grid"); g.beginPath(); g.moveTo(x, T); g.lineTo(x, T + ph); g.stroke();
        g.fillStyle = css("--muted"); g.fillText(this.fmt(Math.round(t / st) * st), x, T + ph + 6);
      }
      // une ligne par machine
      g.textAlign = "right"; g.textBaseline = "middle";
      const pad = Math.min(3, rh * 0.12), bh = rh - 2 * pad, dim = this.agent >= 0;
      for (let k = 0; k < m; k++) {
        const y = T + k * rh + pad;
        g.fillStyle = css("--muted"); if (rh >= 9) g.fillText("M" + (k + 1), L - 6, y + bh / 2);
        g.fillStyle = css("--grid"); g.globalAlpha = 0.35; g.fillRect(L, y, pw, bh); g.globalAlpha = 1;
        const Lk = this.parM[k];
        // première tâche visible (dichotomie sur C : les tâches d'une machine sont rangées par début, donc par fin)
        let lo = 0, hi = Lk.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (d.C[Lk[mid]] <= t0) lo = mid + 1; else hi = mid; }
        let lastPx = -Infinity;
        for (let q = lo; q < Lk.length; q++) {
          const j = Lk[q]; if (d.S[j] >= t1) break;
          const xa = Math.max(L, X(d.S[j])), xb = Math.min(L + pw, X(d.C[j])), w = xb - xa;
          if (w < 1 && Math.floor(xa) === lastPx) continue;          // au plus un bloc minuscule par pixel
          lastPx = Math.floor(xa);
          const a = d.A[j], gap = w >= 4 ? 1 : 0;
          g.globalAlpha = dim && a !== this.agent ? 0.18 : 1;
          g.fillStyle = teinte(a); g.fillRect(xa, y, Math.max(1, w - gap), bh);
          rayures(g, xa, y, w - gap, bh, marque(a));
          if (w >= 22 && bh >= 12) {
            const s = d.nom(a);
            g.font = `600 ${Math.min(fs, bh - 2)}px ${font}`;
            if (g.measureText(s).width + 6 <= w) { g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText(s, xa + w / 2, y + bh / 2 + 0.5); g.textAlign = "right"; }
            g.font = `${fs}px ${font}`;
          }
        }
        g.globalAlpha = 1;
      }
      g.strokeStyle = css("--line"); g.strokeRect(L + 0.5, T + 0.5, pw - 1, ph - 1);
      if (this.mouse && !this.drag) this.survol();
    }
  }

  return { teinte, marque, fondAgent, rayures, Histo, TableVirtuelle, Gantt, niceStep };
})();
