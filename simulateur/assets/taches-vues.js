/* =============================================================================
   Vues de l'onglet « Tâches », sur <canvas> ou en HTML, sans bibliothèque :
     - couleurs d'agent : les 8 teintes de la palette (--a0 … --a7) dans l'ordre fixe ; au-delà de 8 agents, codage
       composite teinte × marque (l'agent 8 reprend la teinte de A avec une rayure, l'agent 16 avec deux…), jamais une
       teinte inventée ;
     - Histo : petit histogramme (barres fines, écart de 2 px, infobulle au survol).
   ============================================================================= */
"use strict";

const TachesVues = (() => {
  const css = n => Charts.css(n);
  /** Teinte de l'agent i (canvas) et sa marque (0 : aucune, 1 : une rayure, 2 : deux…) */
  const teinte = i => css("--a" + (i % 8));
  const marque = i => Math.floor(i / 8);
  /** Fond CSS de la pastille de l'agent i (infobulles) : sa teinte, rayée comme ses barres au-delà de 8 agents */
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

  return { teinte, marque, fondAgent, rayures, Histo };
})();
