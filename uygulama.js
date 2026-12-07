/* Eskimez Yazı — Kolay Osmanlıca okuma-yazma uygulaması */
"use strict";
const NS = "http://www.w3.org/2000/svg";
const VB = [60, 40, 280, 330];           // harf hücresinin görünen bölgesi (400x400 ölçüm düzleminde)
const HARF = Object.fromEntries(VERI.harfler.map(h => [h.id, h]));
const DERS = Object.fromEntries(VERI.dersler.map(d => [d.no, d]));
const $ = (s, k = document) => k.querySelector(s);
const sayfa = $("#sayfa");
let temizlikler = [];

/* ---------- yardımcılar ---------- */
/* Yazı tipi yüklemesi: eski tarayıcılarda document.fonts yoksa ya da hata verirse yine devam et */
const fontYukle = (f, t) => { try { return (document.fonts && document.fonts.load) ? fontYukle(f, t).catch(() => {}) : Promise.resolve(); } catch (e) { return Promise.resolve(); } };
function h(tag, attrs = {}, ...cocuk) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") e.className = v;
    else if (k === "html") e.innerHTML = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of cocuk.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
function s(tag, attrs = {}, ebeveyn) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (ebeveyn) ebeveyn.appendChild(e);
  return e;
}
const ar = (t, cls = "") => h("span", { class: "ar " + cls, lang: "ota" }, t);
const bekle = ms => new Promise(r => setTimeout(r, ms));
const BIZE_YAZIN = "https://docs.google.com/forms/d/e/1FAIpQLSeKX5NBeBaiudzAsx7XNRmrNlDMBv82fJ-GYELKQKSLqEJMTQ/viewform?usp=pp_url&entry.929041082=" + encodeURIComponent("Eskimez Yazı – Kolay Osmanlıca");

/* ---------- ses ---------- */
let calan = null;
function cal(kod, dugme) {
  if (!kod) return;
  if (calan) { calan.pause(); calan.dugme && calan.dugme.classList.remove("caliyor"); }
  const a = new Audio("ses/" + kod + ".mp3");
  a.dugme = dugme; calan = a;
  dugme && dugme.classList.add("caliyor");
  a.onended = a.onerror = () => dugme && dugme.classList.remove("caliyor");
  a.play().catch(() => dugme && dugme.classList.remove("caliyor"));
}
const dinleDugme = (kod, etiket = "Dinle") => {
  const b = h("button", { class: "dinle", title: etiket, "aria-label": etiket, type: "button" }, "🔊");
  b.onclick = e => { e.stopPropagation(); cal(kod, b); };
  return b;
};

/* ---------- ilerleme ---------- */
const ANAHTAR = "elifbaYolu.v1";
const ilerleme = () => { try { const v = JSON.parse(localStorage.getItem(ANAHTAR)); return (v && typeof v === "object" && v.tamam && typeof v.tamam === "object") ? v : { tamam: {} }; } catch (e) { return { tamam: {} }; } };
const kaydet = v => { try { localStorage.setItem(ANAHTAR, JSON.stringify(v)); } catch (e) {} };

/* ---------- Yazıcı: harfin kalemle yazılışını canlandırır ---------- */
let yaziciNo = 0;
class Yazici {
  constructor(kap, { metin, cizgiler, hiz = 150, isaretler = true, boyut = 200, vb = VB, x = 200 }) {
    this.x = x; this.vb = vb; this.metin = metin; this.cizgiler = cizgiler; this.hiz = hiz; this.isaretVar = isaretler; this.boyut = boyut;
    this.kap = h("div", { class: "yazici" }); kap.append(this.kap);
    this.calisiyor = false; this.siradaki = 0; this.kimlik = ++yaziciNo;
    this.kur();
  }
  metinEl(ebeveyn, cls) {
    const t = s("text", { x: this.x, y: 250, "font-size": this.boyut, "text-anchor": "middle", class: cls,
      style: "direction:rtl;unicode-bidi:plaintext;font-family:Amiri" }, ebeveyn);
    t.textContent = this.metin; return t;
  }
  kur() {
    const svg = this.svg = s("svg", { viewBox: this.vb.join(" "), role: "img", "aria-label": "Harfin yazılışı" });
    const defs = s("defs", {}, svg);
    const mask = s("mask", { id: "m" + this.kimlik, maskUnits: "userSpaceOnUse", x: -500, y: -500, width: 3000, height: 1500 }, defs);
    s("rect", { x: -500, y: -500, width: 3000, height: 1500, fill: "#000" }, mask);
    this.metinEl(mask, "").setAttribute("fill", "#fff");
    const kl = s("g", { class: "kilavuz" }, svg);
    s("line", { x1: this.vb[0], x2: this.vb[0] + this.vb[2], y1: 250, y2: 250 }, kl);
    this.metinEl(svg, "golge");
    const g = s("g", { mask: `url(#m${this.kimlik})` }, svg);
    /* Her çizgi: görünmez tam yol (kalemin güzergâhı) + harfin o noktadaki kalınlığında mürekkep parçaları.
       Böylece kalem bir yere varmadan harfin çevresi "boyanmaz". */
    this.parcalar = [];
    this.yollar = this.cizgiler.map(c => {
      const p = s("path", { d: c.d, fill: "none", stroke: "none" }, g);
      const runs = [];
      const pts = (c.d.match(/-?[\d.]+/g) || []).map(Number);
      const P = []; for (let k = 0; k + 1 < pts.length; k += 2) P.push([pts[k], pts[k + 1]]);
      if (c.r && c.r.length === P.length && P.length > 1) {
        let bas = 0, kum = 0, cur = null, d = "";
        for (let k = 1; k < P.length; k++) {
          const sl = Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]);
          const w = Math.round((2 * Math.max(c.r[k - 1], c.r[k]) + 3) / 2) * 2;
          if (cur !== null && w !== cur) { runs.push({ d, w: cur, bas, L: kum - bas }); bas = kum; d = ""; }
          if (!d) d = `M${P[k - 1][0]} ${P[k - 1][1]}`;
          d += ` L${P[k][0]} ${P[k][1]}`; cur = w; kum += sl;
        }
        runs.push({ d, w: cur, bas, L: kum - bas });
      } else runs.push({ d: c.d, w: c.w, bas: 0, L: null });
      runs.forEach(r => {
        r.el = s("path", { d: r.d, fill: "none", stroke: "#22170f", "stroke-width": r.w, "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
      });
      this.parcalar.push(runs);
      return p;
    });
    this.tam = this.metinEl(svg, "tam"); this.tam.style.opacity = 0;
    this.isaret = s("g", { class: "isaret" }, svg);
    this.kalem = s("g", { class: "kalem", opacity: 0 }, svg);
    const govde = s("g", { transform: "rotate(-52) scale(.62)" }, this.kalem);
    s("path", { d: "M0 0 L16 -5 L132 -6 L136 0 L132 6 L16 5 Z", fill: "#a8743f", stroke: "#6b4420", "stroke-width": 1 }, govde);
    s("path", { d: "M30 -3 L128 -3", stroke: "#d9a86a", "stroke-width": 1.6, opacity: .8 }, govde);
    s("path", { d: "M0 0 L16 -5 L16 5 Z", fill: "#2b1a0c" }, govde);
    s("circle", { cx: 0, cy: 0, r: 2.2, fill: "#22170f" }, this.kalem);
    this.kap.append(svg);
    this.uzunluklar = this.yollar.map((p, i) => { try { return p.getTotalLength() || this.cizgiler[i].u; } catch (e) { return this.cizgiler[i].u; } });
    this.parcalar.forEach((runs, i) => {
      const top = runs.reduce((t, r) => t + (r.L || 0), 0) || 1, olc = this.uzunluklar[i] / top;
      runs.forEach(r => {
        if (r.L === null) { r.bas = 0; r.L = this.uzunluklar[i]; }
        else { r.bas *= olc; r.L *= olc; }
        try { r.gercek = r.el.getTotalLength() || r.L; } catch (e) { r.gercek = r.L; }
      });
    });
    this.sifirla();
    this.isaretleriCiz();
  }
  isaretleriCiz() {
    this.isaret.innerHTML = "";
    if (!this.isaretVar) return;
    this.yollar.forEach((p, i) => {
      const L = this.uzunluklar[i];
      if (this.cizgiler[i].tur === "nokta") return;
      const a = p.getPointAtLength(Math.min(4, L)), b = p.getPointAtLength(Math.min(26, L * 0.5));
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      // ok
      const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
      const ox = a.x + nx * 15, oy = a.y + ny * 15;
      const ex = ox + ux * 20, ey = oy + uy * 20;
      s("path", { class: "ok", d: `M${ox} ${oy} L${ex} ${ey} M${ex - ux * 7 + nx * 5} ${ey - uy * 7 + ny * 5} L${ex} ${ey} L${ex - ux * 7 - nx * 5} ${ey - uy * 7 - ny * 5}` }, this.isaret);
      s("circle", { class: "bas-nokta", cx: a.x, cy: a.y, r: 9 }, this.isaret);
      const t = s("text", { class: "bas-no", x: a.x, y: a.y + .5 }, this.isaret); t.textContent = i + 1;
    });
  }
  sifirla(dolu = false) {
    this.yollar.forEach((p, i) => this.ilerlet(i, dolu ? Infinity : 0));
    this.tam.style.opacity = dolu ? 1 : 0;
    this.kalem.setAttribute("opacity", 0);
    this.siradaki = 0;
  }
  /* i. çizgide l uzunluğuna kadar mürekkebi aç */
  ilerlet(i, l) {
    this.parcalar[i].forEach(r => {
      const G = r.gercek + 2, k = Math.max(0, Math.min(1, (l - r.bas) / (r.L || 1)));
      r.el.style.strokeDasharray = `${G} ${G}`;
      r.el.style.strokeDashoffset = k >= 1 ? 0 : G * (1 - k);
      r.el.style.visibility = k > 0 ? "visible" : "hidden";
    });
  }
  durdur() { this.calisiyor = false; cancelAnimationFrame(this.raf); }
  kalemKoy(x, y, kalkik = 0) {
    this.kalem.setAttribute("transform", `translate(${x} ${y - kalkik * 6}) scale(${1 + kalkik * 0.06})`);
    this.kalem.setAttribute("opacity", 1);
  }
  cizgiOynat(i, hiz) {
    return new Promise(bitti => {
      const p = this.yollar[i], L = this.uzunluklar[i];
      const nokta = this.cizgiler[i].tur === "nokta";
      const sure = nokta ? 420 * 150 / hiz : Math.max(300, L / hiz * 1000);
      const bas = performance.now();
      const adim = an => {
        if (!this.calisiyor) return bitti(false);
        let t = Math.min(1, (an - bas) / sure);
        const e = nokta ? t : (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2) * .25 + t * .75;
        this.ilerlet(i, L * e);
        const q = p.getPointAtLength(L * e); this.kalemKoy(q.x, q.y);
        if (t < 1) this.raf = requestAnimationFrame(adim); else bitti(true);
      };
      this.raf = requestAnimationFrame(adim);
    });
  }
  gec(a, b, ms) {
    return new Promise(bitti => {
      const bas = performance.now();
      const adim = an => {
        if (!this.calisiyor) return bitti(false);
        const t = Math.min(1, (an - bas) / ms), k = Math.sin(t * Math.PI);
        this.kalemKoy(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, k);
        if (t < 1) this.raf = requestAnimationFrame(adim); else bitti(true);
      };
      this.raf = requestAnimationFrame(adim);
    });
  }
  async oynat({ yavas = false, tekAdim = false } = {}) {
    if (this.calisiyor) this.durdur();
    if (!tekAdim || this.siradaki >= this.yollar.length) this.sifirla();
    this.calisiyor = true;
    const hiz = yavas ? this.hiz * 0.45 : this.hiz;
    if (this.siradaki === 0) {
      const ilk = this.yollar[0].getPointAtLength(0);
      this.kalemKoy(ilk.x + 30, ilk.y - 30, 1);
      if (!(await this.gec({ x: ilk.x + 30, y: ilk.y - 30 }, ilk, 350))) return;
    }
    while (this.siradaki < this.yollar.length) {
      const i = this.siradaki;
      if (!(await this.cizgiOynat(i, hiz))) return;
      this.siradaki++;
      if (this.siradaki < this.yollar.length) {
        const a = this.yollar[i].getPointAtLength(this.uzunluklar[i]);
        const b = this.yollar[i + 1].getPointAtLength(0);
        if (tekAdim) { this.calisiyor = false; this.kalemKoy(a.x, a.y, 1); return; }
        if (!(await this.gec(a, b, yavas ? 650 : 380))) return;
      }
    }
    this.tam.style.opacity = 1;
    await bekle(250);
    this.kalem.setAttribute("opacity", 0);
    this.calisiyor = false;
    this.bitince && this.bitince();
  }
  isaretler(var_) { this.isaretVar = var_; this.isaretleriCiz(); }
  yokEt() { this.durdur(); this.kap.remove(); }
}

/* ---------- Tuval: öğrencinin iz sürerek / ezbere yazması ---------- */
/* Kalem tercihleri: renk ve kalınlık (cihazda saklanır, bütün yazma alanlarında geçerli) */
const KALEM_RENK = [["Mürekkep", "#22170f"], ["Lacivert", "#1f3f8f"], ["Çini", "#0f5e63"], ["Kiremit", "#c0632f"], ["Mor", "#6a3d8f"]];
const KALEM_KALIN = [["İnce", 7], ["Orta", 13], ["Kalın", 20]];
const kalemTercih = (() => { try { return Object.assign({ renk: "#1f3f8f", w: 13 }, JSON.parse(localStorage.getItem("elifbaYolu.kalem") || "{}")); } catch (e) { return { renk: "#1f3f8f", w: 13 }; } })();
const canliTuvaller = new Set();
const kalemKaydet = () => { try { localStorage.setItem("elifbaYolu.kalem", JSON.stringify(kalemTercih)); } catch (e) {} canliTuvaller.forEach(t => t.kalemCubukKur()); };

class Tuval {
  constructor(kap, { metin, cizgiler = [], rehber = true, boyut = 200, baslangiclar = true, vb = null, x = 200, kilitli = false }) {
    this.x = x; this.vb = vb || VB; this.otoKadraj = !vb; this.metin = metin; this.cizgiler = cizgiler; this.rehber = rehber; this.boyut = boyut; this.baslangiclar = baslangiclar;
    this.izler = [];
    this.kutu = h("div", { class: "tuval-kutu" }); kap.append(this.kutu);
    this.cv = h("canvas", { "aria-label": "Yazma alanı" }); this.kutu.append(this.cv);
    this.sonuc = h("div", { class: "sonuc" });
    const dg = h("div", { class: "dugmeler", style: "justify-content:center;margin-top:8px" },
      h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => { this.izler = []; this.sonuc.innerHTML = ""; this.ciz(); } }, "🧽 Sil"),
      h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => { this.izler.pop(); this.ciz(); } }, "↶ Geri al"),
      this.rehberDugme = h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => this.rehberDegis() }, ""),
      h("button", { class: "dugme kucuk", type: "button", onclick: () => this.kontrol() }, "✓ Kontrol et"));
    this.kalemCubuk = h("div", { class: "kalem-cubuk" });
    this.kalemCubukKur(); canliTuvaller.add(this);
    this.kutu.append(this.kalemCubuk, dg, this.sonuc);
    this.rehberYaz();
    this.olcekle();
    this.olaylar();
    if (window.ResizeObserver) { this.ro = new ResizeObserver(() => this.olcekle()); this.ro.observe(this.kutu); } else { const f = () => this.olcekle(); window.addEventListener("resize", f); this.ro = { disconnect: () => window.removeEventListener("resize", f) }; }
    fontYukle(`${boyut}px Amiri`, metin).then(() => { if (this.otoKadraj) this.kadrajBul(); this.olcekle(); });
  }
  kadrajBul() {
    const c = document.createElement("canvas").getContext("2d");
    c.font = `${this.boyut}px Amiri`; c.direction = "rtl";
    const m = c.measureText(this.metin), w = m.width;
    const ust = (m.actualBoundingBoxAscent || this.boyut * .7), alt = (m.actualBoundingBoxDescent || this.boyut * .3);
    const gen = Math.max(260, w + 70), y0 = 250 - Math.max(ust, 120) - 25, y1 = 250 + Math.max(alt, 50) + 25;
    this.vb = [this.x - gen / 2, y0, gen, y1 - y0];
  }
  kalemCubukKur() {
    const c = this.kalemCubuk; c.innerHTML = "";
    const renkler = h("div", { class: "kalem-grup", role: "group", "aria-label": "Kalem rengi" }, h("span", { class: "kalem-etiket" }, "Renk"));
    KALEM_RENK.forEach(([ad, r]) => renkler.append(h("button", { type: "button", class: "renk" + (kalemTercih.renk === r ? " secili" : ""), title: ad, "aria-label": ad + " kalem",
      "aria-pressed": String(kalemTercih.renk === r), style: `--r:${r}`, onclick: () => { kalemTercih.renk = r; kalemKaydet(); } })));
    const kalin = h("div", { class: "kalem-grup", role: "group", "aria-label": "Kalem kalınlığı" }, h("span", { class: "kalem-etiket" }, "Kalınlık"));
    KALEM_KALIN.forEach(([ad, w]) => kalin.append(h("button", { type: "button", class: "kalinlik" + (kalemTercih.w === w ? " secili" : ""), title: ad, "aria-pressed": String(kalemTercih.w === w),
      onclick: () => { kalemTercih.w = w; kalemKaydet(); } },
      h("span", { class: "cizgi-ornek", style: `height:${Math.round(w / 2.4)}px;background:${kalemTercih.renk}` }), ad)));
    c.append(renkler, kalin);
  }
  rehberYaz() { this.rehberDugme.textContent = this.rehber ? "🙈 Örneği gizle" : "👁 Örneği göster"; }
  rehberDegis() { this.rehber = !this.rehber; this.rehberYaz(); this.ciz(); }
  olcekle() {
    const VB = this.vb, w = Math.min(VB[2] > 300 ? 640 : 420, this.kutu.clientWidth - 20 || 380);
    const dpr = window.devicePixelRatio || 1;
    this.W = w; this.H = w * VB[3] / VB[2];
    this.cv.style.height = this.H + "px"; this.cv.style.width = w + "px"; this.cv.style.maxWidth = w + "px";
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(this.H * dpr);
    this.k = this.cv.width / VB[2];
    this.ciz();
  }
  donustur(ctx) { const VB = this.vb; ctx.setTransform(this.k, 0, 0, this.k, -VB[0] * this.k, -VB[1] * this.k); }
  metinCiz(ctx, renk) {
    ctx.font = `${this.boyut}px Amiri`; ctx.direction = "rtl"; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = renk; ctx.fillText(this.metin, this.x, 250);
  }
  ciz() {
    const VB = this.vb, ctx = this.cv.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    this.donustur(ctx);
    ctx.strokeStyle = "#e2d3b2"; ctx.lineWidth = 1.2; ctx.setLineDash([5, 6]);
    ctx.beginPath(); ctx.moveTo(VB[0], 250); ctx.lineTo(VB[0] + VB[2], 250); ctx.stroke(); ctx.setLineDash([]);
    if (this.rehber) {
      this.metinCiz(ctx, "#ece2cc");
      if (this.baslangiclar) this.cizgiler.forEach((c, i) => {
        const m = /M([-\d.]+) ([-\d.]+)/.exec(c.d); if (!m) return;
        ctx.fillStyle = "#2f7a4f"; ctx.beginPath(); ctx.arc(+m[1], +m[2], 7, 0, 7); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.font = "bold 10px system-ui"; ctx.textAlign = "center"; ctx.direction = "ltr"; ctx.textBaseline = "middle";
        ctx.fillText(i + 1, +m[1], +m[2] + .5);
      });
    }
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const iz of this.izler) {
      ctx.strokeStyle = iz.renk || kalemTercih.renk; ctx.lineWidth = iz.w || kalemTercih.w;
      ctx.beginPath(); iz.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
      if (iz.length === 1) ctx.lineTo(iz[0][0] + .1, iz[0][1]);
      ctx.stroke();
    }
  }
  nokta(e) {
    const VB = this.vb, r = this.cv.getBoundingClientRect();
    return [VB[0] + (e.clientX - r.left) / r.width * VB[2], VB[1] + (e.clientY - r.top) / r.height * VB[3]];
  }
  olaylar() {
    let aktif = null;
    this.cv.addEventListener("pointerdown", e => { e.preventDefault(); try { this.cv.setPointerCapture(e.pointerId); } catch (x) {} aktif = [this.nokta(e)]; aktif.renk = kalemTercih.renk; aktif.w = kalemTercih.w; this.izler.push(aktif); this.ciz(); });
    this.cv.addEventListener("pointermove", e => { if (!aktif) return; aktif.push(this.nokta(e)); this.ciz(); });
    const bit = () => { aktif = null; };
    this.cv.addEventListener("pointerup", bit); this.cv.addEventListener("pointercancel", bit);
  }
  maske(fn) {
    const VB = this.vb, W = Math.ceil(VB[2]), H = Math.ceil(VB[3]);
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d"); ctx.setTransform(1, 0, 0, 1, -VB[0], -VB[1]); fn(ctx);
    return ctx.getImageData(0, 0, W, H).data;
  }
  kontrol() {
    if (!this.izler.length) { this.sonuc.textContent = "Önce harfi yazın."; return; }
    const harf = this.maske(ctx => { ctx.font = `${this.boyut}px Amiri`; ctx.direction = "rtl"; ctx.textAlign = "center"; ctx.fillStyle = "#000"; ctx.fillText(this.metin, this.x, 250); });
    const harfGenis = this.maske(ctx => { ctx.font = `${this.boyut}px Amiri`; ctx.direction = "rtl"; ctx.textAlign = "center"; ctx.fillStyle = "#000"; ctx.strokeStyle = "#000"; ctx.lineWidth = 16; ctx.lineJoin = "round"; ctx.fillText(this.metin, this.x, 250); ctx.strokeText(this.metin, this.x, 250); });
    const izCiz = ek => this.maske(ctx => { ctx.strokeStyle = "#000"; ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (const iz of this.izler) { ctx.lineWidth = (iz.w || 13) + ek; ctx.beginPath(); iz.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); if (iz.length === 1) ctx.lineTo(iz[0][0] + .1, iz[0][1]); ctx.stroke(); } });
    const iz = izCiz(0), izGenis = izCiz(14);
    let hT = 0, hK = 0, iT = 0, iI = 0;
    for (let i = 3; i < harf.length; i += 4) {
      if (harf[i] > 128) { hT++; if (izGenis[i] > 0) hK++; }
      if (iz[i] > 128) { iT++; if (harfGenis[i] > 0) iI++; }
    }
    const kapsama = hK / Math.max(1, hT), isabet = iI / Math.max(1, iT);
    let y, m;
    if (kapsama > .82 && isabet > .8) { y = 3; m = "Çok güzel! Harfin biçimini yakaladınız."; }
    else if (kapsama > .6 && isabet > .62) { y = 2; m = kapsama < .82 ? "İyi! Harfin bazı parçaları eksik kaldı." : "İyi! Biraz daha harfin çizgisi üzerinde kalın."; }
    else { y = 1; m = kapsama < .6 ? "Harfin tamamını yazmayı deneyin; animasyonu bir kez daha izleyin." : "Çizgi harfin dışına taşıyor; daha yavaş yazmayı deneyin."; }
    this.sonuc.innerHTML = `<span class="yildiz">${"★".repeat(y)}${"☆".repeat(3 - y)}</span><br>${m}`;
    this.sonrasi && this.sonrasi(y);
  }
  yokEt() { canliTuvaller.delete(this); this.ro.disconnect(); this.kutu.remove(); }
}

/* ---------- video, yükleme, paylaşım ---------- */
const SITE = "https://dilprogramlari.github.io/eskimez-yazi/";
const videoAdi = id => "videolar/" + String(VERI.harfler.findIndex(x => x.id === id) + 1).padStart(2, "0") + "-" + id + ".mp4";
const TANITIM_VIDEO = "videolar/00-osmanlica-nedir.mp4";
const kelimeVideo = no => "videolar/kelime-" + String(no).padStart(2, "0") + ".mp4";
function videoAc(yer, src) {
  if (yer.firstChild) { yer.innerHTML = ""; return; }
  const v = h("video", { controls: "", playsinline: "", preload: "metadata", src, class: "harf-video" });
  v.onerror = () => { yer.innerHTML = ""; yer.append(h("p", { class: "aciklama" }, "Video açılamadı. İnternet bağlantınızı kontrol edin ya da \"İndir ve paylaş\" sayfasından videoları önceden indirin.")); };
  yer.append(v);
  v.play && v.play().catch(() => {});
}
let yuklemeIstegi = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); yuklemeIstegi = e; document.querySelectorAll(".yukle-dugme").forEach(b => b.hidden = false); });
const iosMu = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const yuklenmisMi = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
const cevrimiciSite = () => location.protocol === "https:" || location.hostname === "localhost";
const PAYLAS_METNI = "Eskimez Yazı: Osmanlıcaya ilk adım. Harflerin kalemle yazılışını adım adım izleyin, okunuşunu dinleyin, kendiniz yazın. Ücretsiz, internetsiz de çalışır: ";
function indirSayfa() {
  const yukleKart = h("div", { class: "kart" }, h("h3", {}, "📲 Uygulamayı yükleyin"));
  if (yuklenmisMi()) yukleKart.append(h("p", {}, "Uygulama bu cihazda yüklü. Ana ekrandaki simgeden açabilirsiniz; internet olmadan da çalışır."));
  else if (!cevrimiciSite()) yukleKart.append(h("p", {}, "Bu kopya bilgisayarınızdaki klasörden açıldı ve internetsiz çalışıyor. Telefona yüklemek için aşağıdaki bağlantıyı kullanın."));
  else {
    const b = h("button", { class: "dugme kiremit yukle-dugme", type: "button", hidden: !yuklemeIstegi,
      onclick: async () => { if (!yuklemeIstegi) return; yuklemeIstegi.prompt(); try { await yuklemeIstegi.userChoice; } catch (e) {} yuklemeIstegi = null; b.hidden = true; } }, "📲 Uygulamayı yükle");
    yukleKart.append(b, h("p", { class: "aciklama" }, iosMu()
      ? "iPhone/iPad: Safari'de alttaki Paylaş düğmesine (kare ve ok) dokunun, sonra \"Ana Ekrana Ekle\"yi seçin."
      : "Düğme görünmüyorsa: tarayıcı menüsünden (⋮) \"Ana ekrana ekle\" ya da \"Uygulamayı yükle\"yi seçin. Bilgisayarda adres çubuğundaki yükleme simgesine tıklayın."),
      h("p", { class: "aciklama" }, "Yükledikten sonra dersler, sesler ve yazma alanları internetsiz çalışır."));
  }
  const videoDurum = h("p", { class: "aciklama" });
  const videoDugme = h("button", { class: "dugme", type: "button" }, "⬇️ Bütün videoları indir (yaklaşık 92 MB)");
  const videoKart = h("div", { class: "kart" }, h("h3", {}, "🎬 Videoları internetsiz izleyin"),
    h("p", {}, "Tanıtım videosunu, 34 harf videosunu ve 12 kelime-cümle videosunu bir kez indirin; sonra internet olmadan izleyebilirsiniz. Wi-Fi'de indirmeniz önerilir."), videoDugme, videoDurum);
  const videolar = [TANITIM_VIDEO, ...VERI.harfler.map(x => videoAdi(x.id)), ...VERI.dersler.filter(d => d.kelime.length).map(d => kelimeVideo(d.no))];
  if (!cevrimiciSite() || !window.caches) { videoDugme.hidden = true; videoDurum.textContent = cevrimiciSite() ? "Bu tarayıcı videoları saklayamıyor; videolar internetle izlenebilir." : "Bu kopyada videolar zaten klasörün içinde; internet gerekmez."; }
  else {
    const say = async () => { const c = await caches.open("eskimez-medya"); let n = 0; for (const u of videolar) if (await c.match(new URL(u, location.href).href)) n++; return n; };
    say().then(n => { videoDurum.textContent = n === videolar.length ? "✓ Bütün videolar bu cihazda." : `${n} / ${videolar.length} video bu cihazda.`; if (n === videolar.length) videoDugme.hidden = true; }).catch(() => {});
    videoDugme.onclick = async () => {
      videoDugme.disabled = true;
      try {
        const c = await caches.open("eskimez-medya"); let n = 0, hata = 0;
        for (const u of videolar) {
          const tam = new URL(u, location.href).href;
          if (!(await c.match(tam))) { try { const y = await fetch(tam, { cache: "reload" }); if (y.ok) await c.put(tam, y); else hata++; } catch (e) { hata++; } }
          n++; videoDurum.textContent = `İndiriliyor: ${n} / ${videolar.length}`;
        }
        videoDurum.textContent = hata ? `${videolar.length - hata} video indirildi, ${hata} video indirilemedi. İnternet bağlantınızı kontrol edip yeniden deneyin.` : "✓ Bütün videolar bu cihazda. Artık internetsiz izleyebilirsiniz.";
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      } catch (e) { videoDurum.textContent = "İndirme yarıda kaldı. Yeniden deneyin."; }
      videoDugme.disabled = false;
    };
  }
  const kitaplar = [["Ders ve Çalışma Kitabı", "pdf/ders-ve-calisma-kitabi.pdf", "Öğrencinin tek kitabı: 13 ders, her harfin yazılışı (başta, ortada, sonda), okuma, kelime ve cümle yazma, cevaplar. A4 yazdırın (130 sayfa)."],
    ["Program Kitapçığı", "pdf/program-kitapcigi.pdf", "Öğretmen ve veli için: programın kimliği, ders akışı, ders planları, ölçme."],
    ["Önce Beni Oku", "pdf/once-beni-oku.pdf", "Kısa kullanım rehberi."]];
  const kitapKart = h("div", { class: "kart" }, h("h3", {}, "📚 Kitaplar (PDF)"),
    h("ul", { class: "kitap-liste" }, kitaplar.map(([ad, yol, ac]) => h("li", {}, h("a", { href: yol, target: "_blank", rel: "noopener", download: "" }, "⬇️ " + ad), h("br"), h("span", { class: "aciklama" }, ac)))));
  const link = cevrimiciSite() ? SITE : SITE;
  const kopyaDurum = h("span", { class: "aciklama" });
  const paylasKart = h("div", { class: "kart" }, h("h3", {}, "💬 Paylaşın"),
    h("p", {}, "Bağlantıyı WhatsApp'tan ya da başka bir yoldan gönderin; açan kişi uygulamayı hemen kullanabilir ve yükleyebilir."),
    h("p", { class: "site-link" }, link),
    h("div", { class: "dugmeler" },
      h("a", { class: "dugme kiremit", href: "https://wa.me/?text=" + encodeURIComponent(PAYLAS_METNI + link), target: "_blank", rel: "noopener" }, "WhatsApp ile gönder"),
      navigator.share ? h("button", { class: "dugme ikincil", type: "button", onclick: () => navigator.share({ title: "Eskimez Yazı", text: PAYLAS_METNI, url: link }).catch(() => {}) }, "Diğer uygulamalar") : null,
      h("button", { class: "dugme ikincil", type: "button", onclick: async () => { try { await navigator.clipboard.writeText(link); kopyaDurum.textContent = "✓ Kopyalandı"; } catch (e) { kopyaDurum.textContent = "Bağlantıyı elle seçip kopyalayın."; } } }, "Bağlantıyı kopyala"), kopyaDurum));
  const yazinKart = h("div", { class: "kart" }, h("h3", {}, "✉️ Bize Yazın"),
    h("p", {}, "Bir hata gördünüz mü, bir öneriniz mi var? Bize yazın; cevap almak isterseniz e-posta adresinizi bırakabilirsiniz. (İnternet bağlantısı gerekir.)"),
    h("div", { class: "dugmeler" }, h("a", { class: "dugme", href: BIZE_YAZIN, target: "_blank", rel: "noopener" }, "✉️ Bize Yazın")));
  sayfa.append(h("h1", {}, "İndir ve paylaş"), yukleKart, videoKart, kitapKart, paylasKart, yazinKart);
}

/* ---------- sayfalar ---------- */
function menuIsaretle(yol) {
  document.querySelectorAll("#menu a").forEach(a => a.classList.toggle("aktif", yol.startsWith(a.getAttribute("href").slice(1))));
}

function anaSayfa() {
  const il = ilerleme();
  const demoKutu = h("div", { class: "yazici-kutu" });
  sayfa.append(
    h("section", { class: "giris" },
      h("div", {},
        h("h1", {}, "Eskimez Yazı"),
        h("div", { class: "alt-baslik" }, "Kolay Osmanlıca: okumaya ve yazmaya ilk adım"),
        h("p", {}, "Osmanlıca, dedelerimizin kullandığı yazıyla yazılmış Türkçedir. Bu programda harfleri tek tek tanıyacak, her harfin kalemle nasıl yazıldığını adım adım izleyecek, okunuşunu dinleyecek ve kendiniz yazacaksınız."),
        h("div", { class: "dugmeler", style: "margin-top:14px" },
          h("a", { class: "dugme", href: "#/nedir" }, "Osmanlıca nedir?"),
          h("a", { class: "dugme kiremit", href: "#/ders/" + ilkEksikDers() }, "Derse başla →"))),
      demoKutu),
    h("div", { class: "adimlar3" },
      h("div", { class: "kart" }, h("div", { class: "ikon" }, "✍️"), h("h3", {}, "İzle"), h("p", {}, "Kalemin harfi nereden başlayıp nasıl yazdığını adım adım görün.")),
      h("div", { class: "kart" }, h("div", { class: "ikon" }, "🔊"), h("h3", {}, "Dinle ve oku"), h("p", {}, "Harfin adını, heceleri ve kelimeleri dinleyin; sonra kendiniz okuyun.")),
      h("div", { class: "kart" }, h("div", { class: "ikon" }, "🖊️"), h("h3", {}, "Yaz"), h("p", {}, "Parmağınızla ya da farenizle harfin üzerinden geçin, sonra ezbere yazın."))),
    h("h2", {}, "Dersler"),
    dersListesi(il));
  const harfler = ["be", "elif", "nun", "mim"];
  let i = 0;
  const demo = () => {
    demoKutu.innerHTML = "";
    const hf = HARF[harfler[i % harfler.length]]; i++;
    const y = new Yazici(demoKutu, { metin: hf.bicim[0].t, cizgiler: hf.bicim[0].k, hiz: 120, vb: hf.vb });
    y.bitince = () => { const t = setTimeout(demo, 1600); temizlikler.push(() => clearTimeout(t)); };
    temizlikler.push(() => y.durdur());
    fontYukle("200px Amiri", hf.h).then(() => setTimeout(() => y.oynat(), 400));
  };
  demo();
}
function ilkEksikDers() { const il = ilerleme(); return (VERI.dersler.find(d => !il.tamam[d.no]) || VERI.dersler[0]).no; }
function dersListesi(il = ilerleme()) {
  return h("div", { class: "ders-liste" }, VERI.dersler.map(d =>
    h("a", { class: "ders-kart" + (il.tamam[d.no] ? " tamam" : ""), href: "#/ders/" + d.no },
      h("span", { class: "no" }, il.tamam[d.no] ? "✓" : d.no),
      h("div", {}, h("div", { class: "baslik" }, d.baslik),
        d.harfler.length ? ar(d.harfler.map(x => HARF[x].h).join(" ")) : h("small", { class: "etiket" }, "okuma ve yazma")))));
}

function dersler() {
  sayfa.append(h("h1", {}, "Dersler"), h("p", { class: "aciklama" }, "Dersleri sırayla izleyin. Her derste yeni harfler, o harflerle kurulmuş heceler, kelimeler ve yazma çalışmaları var."), dersListesi());
}

function nedirSayfa(n = 0) {
  const kartlar = VERI.nedir;
  n = Math.max(0, Math.min(kartlar.length - 1, n));
  const k = kartlar[n];
  const gorsel = h("div", { class: "gorsel" });
  if (n === 2) {
    gorsel.append(h("div", {}, ar(k.ornek[0]), h("div", { class: "lat" }, k.ornek[1]),
      h("div", { html: `<svg class="yon-ok" viewBox="0 0 300 40"><defs><marker id="ucok" markerWidth="10" markerHeight="10" refX="6" refY="5" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#c0632f"/></marker></defs><path d="M280 20 L30 20" stroke="#c0632f" stroke-width="4" marker-end="url(#ucok)" stroke-dasharray="250" stroke-dashoffset="250"><animate attributeName="stroke-dashoffset" from="250" to="0" dur="1.6s" repeatCount="indefinite"/></path></svg>` }),
      h("small", {}, "Okuma yönü: sağdan sola")));
  } else if (n === 3) {
    const kutu = h("div", { class: "bicim-sec", style: "gap:14px" });
    HARF.be.bicim.forEach(b => kutu.append(h("div", { style: "text-align:center" }, ar(b.t, ""), h("br"), h("small", {}, VERI.bicimAdi[b.b]))));
    gorsel.append(h("div", {}, kutu, h("div", { class: "lat" }, k.ornek[1])));
    kutu.querySelectorAll(".ar").forEach(e => e.style.fontSize = "64px");
  } else {
    gorsel.append(h("div", {}, ar(k.ornek[0]), h("div", { class: "lat" }, k.ornek[1])));
  }
  const sayac = h("div", { class: "sayac" }, kartlar.map((_, i) => h("span", { class: i === n ? "aktif" : "" })));
  const tanitimYeri = h("div", { class: "video-yeri" });
  sayfa.append(
    h("h1", {}, "Osmanlıca nedir?"),
    h("div", { class: "dugmeler" }, h("button", { class: "dugme ikincil", type: "button", onclick: () => videoAc(tanitimYeri, TANITIM_VIDEO) }, "🎬 Tanıtım videosunu izle (3 dk)")),
    tanitimYeri,
    h("p", { class: "aciklama" }, `${n + 1} / ${kartlar.length}`),
    h("div", { class: "nedir-kart" }, gorsel,
      h("div", {}, h("h2", { style: "margin-top:0" }, k.baslik), h("p", {}, k.metin),
        h("div", { class: "dugmeler" }, dinleDugme(k.ses, "Bu bölümü dinle"), h("span", { class: "aciklama", style: "margin:0" }, "Dinle")))),
    sayac,
    h("div", { class: "harf-gecis" },
      n > 0 ? h("a", { class: "dugme ikincil", href: "#/nedir/" + (n - 1) }, "← Önceki") : h("span"),
      n < kartlar.length - 1 ? h("a", { class: "dugme", href: "#/nedir/" + (n + 1) }, "Sonraki →") : h("a", { class: "dugme kiremit", href: "#/ders/1" }, "1. derse geç →")));
}

function okumaKartlari(liste, genis = false) {
  return h("div", { class: "okuma" + (genis ? " genis" : "") }, liste.map(([o, l, kod]) => {
    const b = h("button", { type: "button", title: "Okunuşu göster ve dinle" }, ar(o), h("span", { class: "lat" }, l));
    b.onclick = () => { b.classList.add("acik"); cal(kod); };
    return b;
  }));
}

function harfKarti(hf) {
  const a = h("a", { href: "#/harf/" + hf.id }, ar(hf.h), h("strong", {}, hf.ad), h("br"), h("small", {}, hf.ses));
  return a;
}

function dersSayfa(no) {
  const d = DERS[no]; if (!d) return anaSayfa();
  const il = ilerleme();
  sayfa.append(h("p", { class: "aciklama", style: "margin:0" }, h("a", { href: "#/dersler" }, "Dersler"), ` › ${d.no}. ders`),
    h("h1", {}, `${d.no}. Ders · ${d.baslik}`),
    h("div", { class: "not" }, d.bilgi));
  if (d.no === 1) {
    const yer1 = h("div", { class: "video-yeri" });
    sayfa.append(h("p", { style: "margin-top:10px" }, "Önce tanıtım videosunu izleyin ya da ", h("a", { href: "#/nedir" }, "Osmanlıca nedir?"), " bölümünü okuyun (6 kısa kart). Sonra ilk harfimiz elife geçin."),
      h("div", { class: "dugmeler" }, h("button", { class: "dugme ikincil", type: "button", onclick: () => videoAc(yer1, TANITIM_VIDEO) }, "🎬 Osmanlıca nedir? (tanıtım videosu, 3 dk)")), yer1);
  }
  if (d.harfler.length) {
    sayfa.append(h("h2", {}, "1. Harfleri izleyin"),
      h("p", { class: "aciklama" }, "Bir harfe dokunun: kalemin harfi nasıl yazdığını izleyin, okunuşunu dinleyin, sonra siz yazın."),
      h("div", { class: "harf-izgara" }, d.harfler.map(x => harfKarti(HARF[x]))));
  }
  let bol = d.harfler.length ? 2 : 1;
  if (d.hece.length) sayfa.append(h("h2", {}, `${bol++}. Heceleri okuyun`), h("p", { class: "aciklama" }, "Önce kendiniz okuyun, sonra karta dokunup kontrol edin."), okumaKartlari(d.hece));
  if (d.kelime.length) sayfa.append(h("h2", {}, `${bol++}. Kelimeleri okuyun`), okumaKartlari(d.kelime));
  if (d.cumle.length) sayfa.append(h("h2", {}, `${bol++}. Cümleleri okuyun`), okumaKartlari(d.cumle, true));
  sayfa.append(h("h2", {}, `${bol++}. Yazma pratiği`));
  if (d.kelime.length) {
    const kyer = h("div", { class: "video-yeri" });
    sayfa.append(h("p", {}, d.no <= 6
      ? "Videoda kalem bu dersin kelimelerini ve cümlelerini harf harf yazar; her harfin adını ve biçimini (başta, ortada, sonda) söyler. Her kelimeden sonra videoyu durdurup siz de yazın."
      : "Videoda önce kelimenin okunuşunu duyarsınız: videoyu durdurup kelimeyi önce siz yazın. Sonra kalem doğru yazılışı harf harf gösterir; kendi yazınızla karşılaştırın."),
      h("div", { class: "dugmeler" }, h("button", { class: "dugme ikincil", type: "button", onclick: () => videoAc(kyer, kelimeVideo(d.no)) }, "🎬 Kelime ve cümle yazılışı videosu")), kyer);
  }
  if (d.yazma.length) sayfa.append(h("p", {}, "Harfler: Harf sayfasında önce kalemin yazışını izleyin, sonra üzerinden geçin, en son ezbere yazın: ",
    ...d.yazma.flatMap((x, i) => [i ? ", " : "", h("a", { href: "#/harf/" + x + "/yaz" }, HARF[x].ad + " (" + HARF[x].h + ")")]), "."));
  if (d.kelime.length) {
    const gosterimli = d.no <= 6;
    sayfa.append(h("p", {}, gosterimli
      ? "Kelimeler: Önce kalem kelimeyi yazar, siz izlersiniz. Sonra örneğin üzerinden geçersiniz. En son örneğe bakmadan kendiniz yazarsınız."
      : "Kelimeler: Artık önce siz yazıyorsunuz. Kelimeyi dinleyin, yazın; sonra kalemin doğru yazılışını izleyip karşılaştırın."));
    kelimeAtolyesi(sayfa, d.kelime, gosterimli);
  }
  if (d.cumle.length) {
    const gosterimli = d.no <= 6;
    sayfa.append(h("p", {}, gosterimli
      ? "Cümleler: Kalem cümleyi kelime kelime, sağdan sola yazar; noktaları her kelimenin sonunda koyar. Siz izleyin, sonra üzerinden geçin, en son kendiniz yazın. Kelimeler arasında küçük bir boşluk bırakmayı unutmayın."
      : "Cümleler: Cümleyi dinleyin ve önce kendiniz yazın; sonra kalemin doğru yazılışını izleyip karşılaştırın."));
    kelimeAtolyesi(sayfa, d.cumle, gosterimli, "cümle");
  }
  sayfa.append(h("div", { class: "ipucu", style: "margin-top:18px" }, "📌 ", d.ipucu));
  const tamam = h("button", { class: "dugme " + (il.tamam[no] ? "ikincil" : "kiremit"), type: "button" }, il.tamam[no] ? "✓ Bu ders tamamlandı" : "Dersi tamamladım ✓");
  tamam.onclick = () => { const v = ilerleme(); v.tamam[no] = !v.tamam[no]; kaydet(v); git(); };
  sayfa.append(h("div", { class: "harf-gecis" },
    DERS[no - 1] ? h("a", { class: "dugme ikincil", href: "#/ders/" + (no - 1) }, "← Önceki ders") : h("span"),
    tamam,
    DERS[no + 1] ? h("a", { class: "dugme", href: "#/ders/" + (no + 1) }, "Sonraki ders →") : h("a", { class: "dugme", href: "#/oku" }, "Okuma pratiği →")));
}

function harfSayfa(id, kip) {
  const hf = HARF[id]; if (!hf) return harflerSayfa();
  let bicim = 0, yazici = null, tuval = null, izlendi = false;
  const sahne = h("div", {}), tuvalYeri = h("div", {});
  const secici = h("div", { class: "bicim-sec" });
  const ipucu = h("p", { class: "aciklama", style: "text-align:center;margin:0" });
  const isaretKutu = h("input", { type: "checkbox", checked: "" });
  const adimBaslik = h("h3", { style: "margin-top:14px" }, "Nasıl yazılır?");
  const adimListe = h("ol", { class: "adim-liste" });
  const kur = () => {
    yazici && yazici.yokEt(); tuval && tuval.yokEt();
    const b = hf.bicim[bicim];
    yazici = new Yazici(sahne, { metin: b.t, cizgiler: b.k, isaretler: isaretKutu.checked, vb: hf.vb });
    const kilit = izlendi ? null : new Promise(r => { yazici.bitince = () => { izlendi = true; r(); }; });
    tuval = pratikAkisi(tuvalYeri, { metin: b.t, cizgiler: b.k, vb: hf.vb, gosterimli: true, demo: false, kilit });
    ipucu.textContent = VERI.bicimIpucu[b.b];
    adimBaslik.textContent = b.b === "tek" ? "Nasıl yazılır?" : `Nasıl yazılır? (${VERI.bicimAdi[b.b].toLocaleLowerCase("tr")})`;
    adimListe.replaceChildren(...(b.a || hf.adim).map(a => h("li", {}, a)));
    secici.querySelectorAll("button").forEach((x, i) => x.classList.toggle("aktif", i === bicim));
    fontYukle("200px Amiri", b.t).then(() => setTimeout(() => yazici.oynat(), 300));
  };
  hf.bicim.forEach((b, i) => secici.append(h("button", { type: "button", onclick: () => { bicim = i; kur(); } }, ar(b.t), h("small", {}, VERI.bicimAdi[b.b]))));
  const oyn = h("div", { class: "oynatici" },
    h("button", { class: "dugme", type: "button", onclick: () => yazici.oynat() }, "▶ Yaz"),
    h("button", { class: "dugme ikincil", type: "button", onclick: () => yazici.oynat({ yavas: true }) }, "🐢 Yavaş"),
    h("button", { class: "dugme ikincil", type: "button", onclick: () => yazici.oynat({ tekAdim: true }) }, "⏭ Adım adım"),
    h("label", { class: "dugme ikincil", style: "cursor:pointer" }, isaretKutu, " Başlangıç noktaları"),
    h("button", { class: "dugme ikincil", type: "button", onclick: () => videoAc(videoYeri, videoAdi(id)) }, "🎬 Videoyu izle"));
  const videoYeri = h("div", { class: "video-yeri" });
  isaretKutu.onchange = () => yazici.isaretler(isaretKutu.checked);
  const sira = VERI.harfler.findIndex(x => x.id === id);
  const onceki = VERI.harfler[sira - 1], sonraki = VERI.harfler[sira + 1];
  sayfa.append(
    h("p", { class: "aciklama", style: "margin:0" }, h("a", { href: "#/harfler" }, "Harfler"), hf.ders ? [" · ", h("a", { href: "#/ders/" + hf.ders }, hf.ders + ". ders")] : ""),
    h("div", { class: "harf-ust" },
      h("div", { class: "kart" }, secici, ipucu, sahne, oyn, videoYeri),
      h("div", { class: "harf-bilgi" },
        h("div", { style: "display:flex;align-items:center;gap:16px" }, ar(hf.h, "buyuk"),
          h("div", {}, h("div", { class: "ad" }, hf.ad), h("div", {}, "Okunuşu: ", h("span", { class: "sesi" }, hf.ses))),
          dinleDugme(hf.sesAd, "Harfin adını dinle")),
        h("p", { style: "margin-top:10px" }, hf.kolay),
        adimBaslik, adimListe,
        hf.bit ? null : h("p", { class: "ipucu", style: "margin-top:10px" }, "Bu harf kendinden sonraki harfe bağlanmaz. Bu yüzden yalnızca iki biçimi vardır."),
        h("div", { class: "ornek-kutu" }, ar(hf.ornek[0]), h("div", { style: "flex:1" }, h("small", { class: "aciklama" }, "Örnek kelime"), h("div", { style: "font-weight:600" }, hf.ornek[1])), dinleDugme(hf.sesOrnek, "Örnek kelimeyi dinle")))),
    h("h2", { id: "yaz" }, "Sen de yaz"),
    h("p", { class: "aciklama" }, "Sıra: önce yukarıda kalemi izleyin, sonra örneğin üzerinden geçin, en son örneğe bakmadan yazın. Başka bir biçimi çalışmak için üstteki düğmelerden seçin."),
    tuvalYeri,
    h("div", { class: "harf-gecis" },
      onceki ? h("a", { class: "dugme ikincil", href: "#/harf/" + onceki.id }, "← ", onceki.ad) : h("span"),
      sonraki ? h("a", { class: "dugme", href: "#/harf/" + sonraki.id }, sonraki.ad, " →") : h("span")));
  kur();
  temizlikler.push(() => yazici && yazici.durdur());
  if (kip === "yaz") setTimeout(() => $("#yaz").scrollIntoView({ behavior: "smooth" }), 200);
}

function harflerSayfa() {
  sayfa.append(h("h1", {}, "Bütün harfler"),
    h("p", { class: "aciklama" }, "Elifbâda 33 harf ve birleşik lamelif vardır. Bir harfe dokunarak yazılışını izleyin."));
  for (const d of VERI.dersler.filter(d => d.harfler.length)) {
    sayfa.append(h("h2", {}, `${d.no}. ders · ${d.baslik}`), h("div", { class: "harf-izgara" }, d.harfler.map(x => harfKarti(HARF[x]))));
  }
}

function havuz(sonDers, alanlar = ["kelime"]) {
  const out = [];
  for (const d of VERI.dersler) if (d.no <= sonDers) for (const a of alanlar) out.push(...d[a]);
  const g = new Set();
  return out.filter(x => !g.has(x[0]) && g.add(x[0]));
}
function dersSecici(deger, degisti) {
  const sel = h("select", {}, VERI.dersler.filter(d => d.kelime.length).map(d => h("option", { value: d.no, selected: d.no == deger ? "" : false }, `1.–${d.no}. dersin kelimeleri`)));
  sel.onchange = () => degisti(+sel.value);
  return sel;
}
const rastgele = a => a[Math.floor(Math.random() * a.length)];
const karistir = a => a.map(x => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(x => x[1]);

let pratikDers = 13;
function okuSayfa() {
  const alan = h("div", {});
  let kip = "oku", dogru = 0, toplam = 0;
  const kipDugmeleri = h("div", { class: "dugmeler" });
  const ciz = () => {
    alan.innerHTML = ""; kipDugmeleri.innerHTML = "";
    [["oku", "📖 Oku ve kontrol et"], ["bul", "👂 Dinle ve bul"]].forEach(([k, t]) => kipDugmeleri.append(h("button", { type: "button", class: "dugme kucuk " + (kip === k ? "aktif" : "ikincil"), onclick: () => { kip = k; dogru = toplam = 0; ciz(); } }, t)));
    const p = havuz(pratikDers, kip === "oku" ? ["kelime", "cumle"] : ["kelime"]);
    if (kip === "oku") {
      const x = rastgele(p);
      const lat = h("div", { style: "text-align:center;font-size:24px;color:var(--kiremit);font-weight:600;min-height:36px" });
      alan.append(h("div", { class: "kart", style: "margin-top:12px" },
        h("p", { class: "aciklama", style: "text-align:center" }, "Kelimeyi önce kendiniz okuyun. Sonra okunuşunu açın."),
        h("div", { class: "soru-ar ar", lang: "ota" }, x[0]), lat,
        h("div", { class: "dugmeler", style: "justify-content:center;margin-top:10px" },
          h("button", { class: "dugme kiremit", type: "button", onclick: () => { lat.textContent = x[1]; cal(x[2]); } }, "Okunuşunu göster 🔊"),
          h("button", { class: "dugme", type: "button", onclick: ciz }, "Sonraki →"))));
    } else {
      const x = rastgele(p);
      const yanlis = karistir(p.filter(y => y[0] !== x[0])).slice(0, 2);
      const sec = karistir([x, ...yanlis]);
      const sonuc = h("div", { class: "sonuc" });
      const dg = h("div", { class: "secenekler" }, sec.map(y => {
        const b = h("button", { type: "button", lang: "ota" }, y[0]);
        b.onclick = () => {
          if (dg.dataset.bitti) return; dg.dataset.bitti = 1; toplam++;
          if (y === x) { dogru++; b.classList.add("dogru"); sonuc.textContent = "Doğru! " + x[1]; }
          else { b.classList.add("yanlis"); [...dg.children][sec.indexOf(x)].classList.add("dogru"); sonuc.textContent = "Doğrusu yeşil olan: " + x[1]; }
          skor.textContent = `Puan: ${dogru} / ${toplam}`;
        };
        return b;
      }));
      const skor = h("div", { class: "skor" }, `Puan: ${dogru} / ${toplam}`);
      alan.append(h("div", { class: "kart", style: "margin-top:12px" },
        h("p", { class: "aciklama", style: "text-align:center" }, "Kelimeyi dinleyin ve Osmanlıca yazılışını bulun."),
        h("div", { style: "display:flex;justify-content:center;margin-bottom:12px" }, (() => { const d = dinleDugme(x[2], "Kelimeyi dinle"); d.style.width = d.style.height = "64px"; d.style.fontSize = "28px"; setTimeout(() => cal(x[2], d), 300); return d; })()),
        dg, sonuc, skor,
        h("div", { class: "dugmeler", style: "justify-content:center;margin-top:10px" }, h("button", { class: "dugme", type: "button", onclick: ciz }, "Sonraki →"))));
    }
  };
  sayfa.append(h("h1", {}, "Okuma pratiği"),
    h("div", { class: "filtre" }, kipDugmeleri, h("span", { style: "flex:1" }), dersSecici(pratikDers, v => { pratikDers = v; ciz(); })),
    alan);
  ciz();
}

/* Önce göster, sonra yazdır: ① İzle → ② Üzerinden geç → ③ Kendin yaz
   gosterimli=false ise (bağımsız): önce öğrenci yazar, sonra doğrusu kalemle gösterilir. */
function pratikAkisi(kap, { metin, cizgiler, vb, x = 200, gosterimli = true, demo = true, kilit = null }) {
  const kutu = h("div", { class: "akis" }); kap.append(kutu);
  let yazici = null, tuval = null, olu = false;
  const adimlar = gosterimli ? ["İzleyin", "Üzerinden geçin", "Kendiniz yazın"] : ["Kendiniz yazın", "Doğrusunu izleyin"];
  const gosterge = h("div", { class: "akis-adim" });
  const sahne = h("div", { class: "akis-sahne" });
  const alt = h("div", { class: "dugmeler", style: "justify-content:center;margin-top:8px" });
  kutu.append(gosterge, sahne, alt);
  const isaretle = i => { gosterge.innerHTML = ""; adimlar.forEach((t, k) => gosterge.append(h("span", { class: k === i ? "aktif" : k < i ? "gecti" : "" }, `${k + 1}. ${t}`))); };
  const temizle = () => { yazici && yazici.yokEt(); tuval && tuval.yokEt(); yazici = tuval = null; sahne.innerHTML = ""; alt.innerHTML = ""; };
  const izle = (sonra, sonrakiEtiket) => {
    temizle();
    const yk = h("div", { class: "akis-yazici" }); sahne.append(yk);
    yazici = new Yazici(yk, { metin, cizgiler, vb, x, hiz: 135 });
    const ileri = h("button", { class: "dugme kiremit", type: "button", disabled: "", onclick: sonra }, sonrakiEtiket);
    alt.append(h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => yazici.oynat() }, "↻ Tekrar izle"),
      h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => yazici.oynat({ yavas: true }) }, "🐢 Yavaş"), ileri);
    yazici.bitince = () => ileri.removeAttribute("disabled");
    fontYukle("200px Amiri", metin).then(() => setTimeout(() => !olu && yazici && yazici.oynat(), 350));
  };
  const uzerinden = () => {
    isaretle(gosterimli ? 1 : 0); temizle();
    sahne.append(h("p", { class: "aciklama", style: "text-align:center;margin:4px 0" }, "Yeşil noktadan başlayın; kalemin yaptığı gibi örneğin üzerinden geçin."));
    tuval = new Tuval(sahne, { metin, cizgiler, vb, x, rehber: true });
    const ileri = h("button", { class: "dugme kiremit", type: "button", onclick: kendin }, "Şimdi örneğe bakmadan yazın →");
    ileri.style.display = "none";
    tuval.sonrasi = y => { if (y >= 2) ileri.style.display = ""; };
    alt.append(demo || !gosterimli ? h("button", { class: "dugme ikincil kucuk", type: "button", onclick: () => { isaretle(0); izle(uzerinden, "Şimdi siz yazın →"); } }, "✍ Kalemi yeniden izle") : null, ileri);
  };
  const kendin = () => {
    isaretle(gosterimli ? 2 : 0); temizle();
    sahne.append(h("p", { class: "aciklama", style: "text-align:center;margin:4px 0" }, gosterimli ? "Şimdi örnek yok: kendiniz yazın, sonra kontrol edin." : "Önce kendiniz yazın. Sonra kalemin doğru yazılışını izleyip karşılaştırın."));
    tuval = new Tuval(sahne, { metin, cizgiler, vb, x, rehber: false, baslangiclar: false });
    const gost = h("button", { class: "dugme kiremit", type: "button" }, gosterimli ? "Doğrusunu göster" : "Doğrusunu izle →");
    gost.onclick = () => {
      if (gosterimli) { if (!tuval.rehber) tuval.rehberDegis(); return; }
      isaretle(1);
      const yk = h("div", { class: "akis-yazici", style: "margin-top:10px" }); sahne.append(yk);
      yazici && yazici.yokEt();
      yazici = new Yazici(yk, { metin, cizgiler, vb, x, hiz: 135 });
      yazici.oynat(); gost.remove();
    };
    alt.append(gost);
  };
  const basla = () => {
    if (!gosterimli) return kendin();
    if (demo) { isaretle(0); izle(uzerinden, "Şimdi siz yazın →"); } else uzerinden();
  };
  if (kilit) {
    isaretle(0);
    sahne.append(h("p", { class: "not", style: "text-align:center" }, "Önce yukarıda kalemin bu harfi nasıl yazdığını izleyin. Yazılış bitince burada sıra size gelecek."));
    kilit.then(() => { if (!olu) basla(); });
  } else basla();
  return { yokEt() { olu = true; temizle(); kutu.remove(); } };
}

/* Kelime atölyesi: dersin kelimelerinden birini seç → (gösterimli) izle, üzerinden geç, kendin yaz */
function kelimeAtolyesi(kap, liste, gosterimli, tur = "kelime") {
  const Tur = tur === "cümle" ? "Cümle" : "Kelime";
  const pano = h("div", { class: "kart" }); kap.append(pano);
  const secim = h("div", { class: "kelime-sec" }), bas = h("div", {}), yer = h("div", {});
  pano.append(secim, bas, yer);
  let akis = null, sec = 0;
  const kelimeler = liste.filter(x => VERI.kelimeYaz[x[0]]);
  const kur = () => {
    akis && akis.yokEt(); bas.innerHTML = "";
    secim.querySelectorAll("button").forEach((b, i) => b.classList.toggle("aktif", i === sec));
    const x = kelimeler[sec], kw = VERI.kelimeYaz[x[0]];
    const d = dinleDugme(x[2], Tur + "yi dinle");
    bas.append(h("div", { style: "display:flex;gap:12px;align-items:center;justify-content:center;margin:8px 0" }, d,
      h("div", {}, h("div", { class: "aciklama", style: "margin:0" }, gosterimli ? `Yazacağımız ${tur}:` : `Bu ${tur}yi Osmanlıca yazın:`),
        h("div", { style: "font-size:22px;font-weight:700;color:var(--kiremit)" }, x[1]))));
    akis = pratikAkisi(yer, { metin: x[0], cizgiler: kw.k, vb: kw.vb, x: 700, gosterimli });
    setTimeout(() => cal(x[2], d), 250);
  };
  kelimeler.forEach((x, i) => secim.append(h("button", { type: "button", onclick: () => { sec = i; kur(); } }, gosterimli && tur === "kelime" ? ar(x[0]) : x[1])));
  if (!gosterimli) secim.append(h("button", { type: "button", title: "Sıradaki " + tur, onclick: () => { sec = (sec + 1) % kelimeler.length; kur(); } }, "Sıradaki " + tur + " ›"));
  if (kelimeler.length) kur();
  temizlikler.push(() => akis && akis.yokEt());
}

function yazSayfa() {
  const il = ilerleme();
  const harfSec = h("select", {}, VERI.harfler.map(x => h("option", { value: x.id }, `${x.h}  ${x.ad}`)));
  const git2 = h("button", { class: "dugme", type: "button", onclick: () => location.hash = "#/harf/" + harfSec.value + "/yaz" }, "Bu harfi yaz →");
  const dikteYeri = h("div", {}), cumleYeri = h("div", {});
  let cumleDers = Math.max(3, pratikDers);
  sayfa.append(h("h1", {}, "Yazma pratiği"),
    h("div", { class: "kart" }, h("h3", {}, "1. Harf yazma"),
      h("p", {}, "Bir harf seçin: önce kalemin yazışını izleyin, sonra örneğin üzerinden geçin, en son ezbere yazın."),
      h("div", { class: "dugmeler" }, harfSec, git2)),
    h("h2", {}, "2. Dikte"),
    h("div", { class: "filtre" }, h("span", {}, "Kelimeyi dinleyin, kendiniz yazın; sonra kalemin doğru yazılışını izleyin."), h("span", { style: "flex:1" }), dersSecici(pratikDers, v => { pratikDers = v; dikteYeri.innerHTML = ""; kelimeAtolyesi(dikteYeri, havuz(pratikDers), false); })),
    dikteYeri,
    h("h2", {}, "3. Cümle dikte"),
    h("div", { class: "filtre" }, h("span", {}, "Cümleyi dinleyin, kendiniz yazın; sonra kalemin doğru yazılışını izleyin."), h("span", { style: "flex:1" }), dersSecici(cumleDers, v => { cumleDers = v; cumleYeri.innerHTML = ""; kelimeAtolyesi(cumleYeri, havuz(cumleDers, ["cumle"]), false, "cümle"); })),
    cumleYeri,
    h("p", { class: "ipucu", style: "margin-top:14px" }, "📌 Dikte bir öz değerlendirmedir: yazdığınızı doğrusuyla karşılaştırın. Kâğıt-kalemle çalışmak da en az ekran kadar faydalıdır."));
  kelimeAtolyesi(dikteYeri, havuz(pratikDers), false);
  kelimeAtolyesi(cumleYeri, havuz(cumleDers, ["cumle"]), false, "cümle");
}

/* ---------- yönlendirme ---------- */
function git() {
  temizlikler.forEach(f => { try { f(); } catch (e) {} }); temizlikler = [];
  if (calan) { calan.pause(); calan = null; }
  sayfa.innerHTML = "";
  const yol = location.hash.replace(/^#/, "") || "/";
  const p = yol.split("/").filter(Boolean);
  menuIsaretle(yol);
  try { sayfaAc(p); } catch (e) {
    console.error(e);
    sayfa.innerHTML = "";
    sayfa.append(h("div", { class: "kart hata-kart" }, h("h2", {}, "Bu sayfa açılırken bir sorun oldu"),
      h("p", {}, "Lütfen sayfayı yenileyin. Sorun sürerse ana sayfadan devam edebilirsiniz."),
      h("div", { class: "dugmeler" }, h("button", { class: "dugme", type: "button", onclick: () => location.reload() }, "↻ Yenile"),
        h("a", { class: "dugme ikincil", href: "#/" }, "Ana sayfa"))));
  }
  if (!(p[0] === "harf" && p[2] === "yaz")) window.scrollTo(0, 0);
}
function sayfaAc(p) {
  if (p[0] === "nedir") nedirSayfa(+(p[1] || 0));
  else if (p[0] === "dersler") dersler();
  else if (p[0] === "ders") dersSayfa(+p[1]);
  else if (p[0] === "harf") harfSayfa(p[1], p[2]);
  else if (p[0] === "harfler") harflerSayfa();
  else if (p[0] === "oku") okuSayfa();
  else if (p[0] === "yaz") yazSayfa();
  else if (p[0] === "indir") indirSayfa();
  else anaSayfa();
}
window.addEventListener("hashchange", git);
window.addEventListener("unhandledrejection", e => { console.warn("Yakalanan hata:", e.reason); e.preventDefault && e.preventDefault(); });
git();
