import * as THREE from 'three';

/* =====================================================================
   程序化贴图（canvas 生成，零外部资源）
   严格保持所有 D() / drnd() 调用顺序，确保与单文件版完全一致
   ===================================================================== */
export function createTextures({ D, drnd, MAX_ANISO }) {
  function cv(size) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    return c;
  }

  function leafTexture() {
    const SZ = 1024, C = SZ / 2, c = cv(SZ), g = c.getContext('2d');
    g.clearRect(0, 0, SZ, SZ);
    const leaf = (x, y, len, wid, rot, hue) => {
      g.save(); g.translate(x, y); g.rotate(rot);
      const N = 16, edge = [];
      for (let k = 0; k <= N; k++) {
        const t = k / N;
        const w = wid * Math.sin(Math.PI * Math.pow(t, .82)) * (1 - .10 * t);
        const tooth = (k > 0 && k < N) ? (k % 2 ? 1.0 : .86) : 1;
        edge.push([w * tooth, -len * t]);
      }
      g.beginPath(); g.moveTo(0, 0);
      for (let k = 1; k <= N; k++) g.lineTo(edge[k][0], edge[k][1] - (k % 2 ? 0 : len * .004));
      for (let k = N; k >= 1; k--) g.lineTo(-edge[k][0], edge[k][1] - (k % 2 ? 0 : len * .004));
      g.closePath();
      const grd = g.createLinearGradient(-wid, 0, wid, -len);
      grd.addColorStop(0, `hsl(${hue},36%,19%)`);
      grd.addColorStop(.42, `hsl(${hue + 3},46%,38%)`);
      grd.addColorStop(1, `hsl(${hue + 9},52%,57%)`);
      g.fillStyle = grd; g.fill();
      g.save(); g.clip();
      // 主脉
      g.strokeStyle = `hsla(${hue + 14},38%,78%,.62)`; g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(0, 2); g.quadraticCurveTo(wid * .12, -len * .5, 0, -len * .96); g.stroke();
      // 8 对侧脉
      for (let k = 1; k <= 8; k++) {
        const t = k / 9, yy = -len * t, ww = wid * Math.sin(Math.PI * Math.pow(t, .82)) * .82;
        g.strokeStyle = `hsla(${hue + 12},36%,74%,${(.42 - t * .16).toFixed(3)})`;
        g.lineWidth = 1.5 - t * .7;
        for (const s of [-1, 1]) {
          g.beginPath(); g.moveTo(0, yy);
          g.quadraticCurveTo(s * ww * .55, yy - len * .045, s * ww * .96, yy - len * .115); g.stroke();
        }
      }
      // 叶肉斑驳 + 少量病斑
      for (let k = 0; k < 26; k++) {
        g.fillStyle = `hsla(${hue + drnd(-12, 18)},${drnd(28, 52) | 0}%,${drnd(28, 66) | 0}%,${drnd(.03, .13).toFixed(3)})`;
        g.beginPath();
        g.ellipse(drnd(-wid * .75, wid * .75), -len * drnd(.08, .92), drnd(3, 14), drnd(6, 26), drnd(-.5, .5), 0, 6.2832);
        g.fill();
      }
      g.strokeStyle = 'rgba(235,255,214,.10)'; g.lineWidth = wid * .28;
      g.beginPath(); g.moveTo(-wid * .28, -len * .12);
      g.quadraticCurveTo(-wid * .16, -len * .55, 0, -len * .88); g.stroke();
      g.restore();
      g.lineWidth = 1.8; g.strokeStyle = `hsla(${hue - 6},40%,16%,.75)`; g.stroke();
      g.restore();
    };
    for (let i = 0; i < 38; i++) {
      const a = D() * Math.PI * 2, r = 80 + D() * 350;
      leaf(C + Math.cos(a) * r, C + Math.sin(a) * r,
        180 + D() * 200, 56 + D() * 56,
        D() * Math.PI * 2, 92 + D() * 38);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO;
    return t;
  }

  function fernTexture() {
    const SZ = 1024, c = cv(SZ), g = c.getContext('2d');
    g.clearRect(0, 0, SZ, SZ);
    const frond = (x0, rot, scale) => {
      g.save(); g.translate(x0, SZ + 16); g.rotate(rot); g.scale(scale, scale);
      g.strokeStyle = 'hsla(108,32%,22%,1)'; g.lineWidth = 6;
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(26, -420, -8, -880); g.stroke();
      for (let i = 0; i < 26; i++) {
        const t = i / 26, y = -t * 850, len = 182 * (1 - t * .78) + 14;
        const bx = 10 * Math.sin(t * Math.PI) - t * 14;
        for (const s of [-1, 1]) {
          g.save(); g.translate(bx, y);
          g.beginPath(); g.moveTo(0, 0);
          g.quadraticCurveTo(s * len * .46, -len * .20, s * len, -len * .56);
          g.quadraticCurveTo(s * len * .58, -len * .08, 0, 0);
          g.closePath();
          const hue = 98 + t * 24;
          const grd = g.createLinearGradient(0, 0, s * len, -len * .5);
          grd.addColorStop(0, `hsla(${hue},40%,${24 + t * 18}%,1)`);
          grd.addColorStop(1, `hsla(${hue + 8},48%,${40 + t * 22}%,1)`);
          g.fillStyle = grd; g.fill();
          g.strokeStyle = `hsla(${hue + 12},40%,74%,.48)`; g.lineWidth = 1.4;
          g.beginPath(); g.moveTo(0, 0);
          g.quadraticCurveTo(s * len * .5, -len * .22, s * len * .94, -len * .52); g.stroke();
          for (let k = 1; k <= 5; k++) {
            const q = k / 6;
            g.strokeStyle = `hsla(${hue + 10},38%,68%,.32)`; g.lineWidth = 1.0;
            g.beginPath();
            g.moveTo(s * len * q * .92, -len * .52 * q);
            g.lineTo(s * len * (q * .92 + .05), -len * (.52 * q + .10)); g.stroke();
          }
          g.restore();
        }
      }
      g.restore();
    };
    frond(188, -.10, .95); frond(512, 0, 1.0); frond(836, .10, .95);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO;
    return t;
  }

  function softDot() {
    const SZ = 128, C = SZ / 2, c = cv(SZ), g = c.getContext('2d');
    const grd = g.createRadialGradient(C, C, 0, C, C, C);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(.35, 'rgba(255,255,255,.55)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, SZ, SZ);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  function barkTexture() {
    const SZ = 512, c = cv(SZ), g = c.getContext('2d');
    g.fillStyle = '#5a4732'; g.fillRect(0, 0, SZ, SZ);
    for (let i = 0; i < 760; i++) {
      const x = D() * SZ, y = D() * SZ, h = 36 + D() * 300;
      g.strokeStyle = `rgba(${26 + D() * 34 | 0},${18 + D() * 24 | 0},${10 + D() * 16 | 0},${(.10 + D() * .28).toFixed(3)})`;
      g.lineWidth = .8 + D() * 4.2;
      g.beginPath(); g.moveTo(x, y);
      g.bezierCurveTo(x + drnd(-5, 5), y + h * .3, x + drnd(-7, 7), y + h * .7, x + drnd(-4, 4), y + h); g.stroke();
      g.strokeStyle = `rgba(${168 + D() * 56 | 0},${138 + D() * 46 | 0},${98 + D() * 36 | 0},${(.04 + D() * .13).toFixed(3)})`;
      g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(x + 3.5, y); g.lineTo(x + drnd(1, 6), y + h); g.stroke();
    }
    for (let i = 0; i < 170; i++) {
      const x = D() * SZ, y = D() * SZ, w = 6 + D() * 34;
      g.strokeStyle = `rgba(26,18,10,${(.12 + D() * .22).toFixed(3)})`; g.lineWidth = 1 + D() * 2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y + drnd(-4, 4)); g.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const x = D() * SZ, y = D() * SZ, r = 7 + D() * 15;
      for (let k = 4; k >= 1; k--) {
        g.strokeStyle = `rgba(48,32,18,${.10 + .09 * (4 - k)})`; g.lineWidth = 2;
        g.beginPath(); g.ellipse(x, y, r * k * .32, r * k * .60, 0, 0, 6.2832); g.stroke();
      }
    }
    for (let i = 0; i < 120; i++) {
      g.fillStyle = `rgba(${64 + D() * 44 | 0},${88 + D() * 52 | 0},${40 + D() * 30 | 0},${(.03 + D() * .13).toFixed(3)})`;
      g.beginPath(); g.ellipse(D() * SZ, D() * SZ, 4 + D() * 24, 3 + D() * 13, D() * 3, 0, 6.2832); g.fill();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = MAX_ANISO;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 3); return t;
  }

  function makeTex(c, rx = 1, ry = 1) {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry); t.anisotropy = MAX_ANISO;
    return t;
  }

  function bumpFrom(src, rx = 1, ry = 1) {
    const c = cv(src.width), g = c.getContext('2d');
    g.drawImage(src, 0, 0);
    const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const l = (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) | 0;
      d[i] = d[i + 1] = d[i + 2] = l; d[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry); t.anisotropy = MAX_ANISO;
    return t;
  }

  function logTexture() {
    const SZ = 512, c = cv(SZ), g = c.getContext('2d');
    g.fillStyle = '#8a6c48'; g.fillRect(0, 0, SZ, SZ);
    for (let i = 0; i < 820; i++) {
      const x = D() * SZ, y = D() * SZ, h = 34 + D() * 300;
      g.strokeStyle = `rgba(${42 + D() * 46 | 0},${28 + D() * 32 | 0},${16 + D() * 20 | 0},${(.05 + D() * .20).toFixed(3)})`;
      g.lineWidth = .6 + D() * 3.4;
      g.beginPath(); g.moveTo(x, y);
      g.bezierCurveTo(x + drnd(-4, 4), y + h * .3, x + drnd(-6, 6), y + h * .7, x + drnd(-3, 3), y + h); g.stroke();
      g.strokeStyle = `rgba(${186 + D() * 54 | 0},${156 + D() * 50 | 0},${116 + D() * 40 | 0},${(.04 + D() * .12).toFixed(3)})`;
      g.lineWidth = .9;
      g.beginPath(); g.moveTo(x + 3, y); g.lineTo(x + drnd(0, 5), y + h); g.stroke();
    }
    for (let i = 0; i < 9; i++) {
      const x = D() * SZ, y = D() * SZ, r = 6 + D() * 16;
      for (let k = 4; k >= 1; k--) {
        g.strokeStyle = `rgba(56,38,22,${.10 + .08 * (4 - k)})`; g.lineWidth = 2;
        g.beginPath(); g.ellipse(x, y, r * k * .34, r * k * .62, 0, 0, 6.2832); g.stroke();
      }
    }
    for (let i = 0; i < 80; i++) {
      g.fillStyle = `rgba(${68 + D() * 42 | 0},${90 + D() * 52 | 0},${42 + D() * 30 | 0},${(.03 + D() * .12).toFixed(3)})`;
      g.beginPath(); g.ellipse(D() * SZ, D() * SZ, 4 + D() * 22, 3 + D() * 12, D() * 3, 0, 6.2832); g.fill();
    }
    return c;
  }

  function plankTexture() {
    const SZ = 512, c = cv(SZ), g = c.getContext('2d');
    g.fillStyle = '#a07c52'; g.fillRect(0, 0, SZ, SZ);
    const N = 4, bw = SZ / N;
    for (let b = 0; b < N; b++) {
      const x0 = b * bw;
      g.fillStyle = `hsl(${30 + D() * 8},${28 + D() * 12}%,${34 + D() * 12}%)`;
      g.fillRect(x0, 0, bw, SZ);
      for (let i = 0; i < 110; i++) {
        const x = x0 + D() * bw, y = D() * SZ, h = 40 + D() * 260;
        g.strokeStyle = `rgba(${50 + D() * 40 | 0},${34 + D() * 26 | 0},${20 + D() * 18 | 0},${(.05 + D() * .18).toFixed(3)})`;
        g.lineWidth = .6 + D() * 2.2;
        g.beginPath(); g.moveTo(x, y);
        g.bezierCurveTo(x + drnd(-3, 3), y + h * .4, x + drnd(-4, 4), y + h * .7, x + drnd(-2, 2), y + h); g.stroke();
      }
      g.fillStyle = 'rgba(28,20,12,.72)'; g.fillRect(x0, 0, 3, SZ);
      g.fillStyle = 'rgba(226,200,158,.16)'; g.fillRect(x0 + 3, 0, 2, SZ);
      for (const yy of [42, SZ - 42]) {
        g.fillStyle = 'rgba(38,36,32,.85)'; g.beginPath(); g.arc(x0 + bw * .5, yy, 4.2, 0, 6.2832); g.fill();
        g.fillStyle = 'rgba(198,186,164,.30)'; g.beginPath(); g.arc(x0 + bw * .5 - .8, yy - .8, 1.6, 0, 6.2832); g.fill();
      }
    }
    return c;
  }

  function shingleTexture() {
    const SZ = 512, c = cv(SZ), g = c.getContext('2d');
    g.fillStyle = '#43413b'; g.fillRect(0, 0, SZ, SZ);
    const rows = 9, rh = SZ / rows, cols = 6, cw = SZ / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) ? cw * .5 : 0;
      for (let k = -1; k <= cols; k++) {
        const x = k * cw + off, y = r * rh;
        g.fillStyle = `hsl(${30 + D() * 16},${7 + D() * 8}%,${32 + D() * 22}%)`;
        g.fillRect(x + 2, y + 2, cw - 4, rh - 5);
        for (let i = 0; i < 7; i++) {
          g.strokeStyle = `rgba(${20 + D() * 30 | 0},${18 + D() * 24 | 0},${16 + D() * 20 | 0},${(.10 + D() * .18).toFixed(3)})`;
          g.lineWidth = .7;
          const xx = x + 5 + D() * (cw - 10);
          g.beginPath(); g.moveTo(xx, y + 4); g.lineTo(xx + drnd(-3, 3), y + rh - 7); g.stroke();
        }
        g.fillStyle = 'rgba(10,10,10,.72)'; g.fillRect(x + 2, y + rh - 6, cw - 4, 4);
        g.fillStyle = 'rgba(214,208,190,.17)'; g.fillRect(x + 2, y + 2, cw - 4, 2);
        if (D() < .22) { g.fillStyle = 'rgba(78,96,52,.24)'; g.fillRect(x + 3, y + rh - 11, cw - 6, 5); }
      }
    }
    return c;
  }

  function stoneTexture() {
    const SZ = 512, c = cv(SZ), g = c.getContext('2d');
    g.fillStyle = '#34332e'; g.fillRect(0, 0, SZ, SZ);
    const rows = 6, rh = SZ / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) ? 48 : 0;
      for (let k = -1; k < 8; k++) {
        const w = 74 + D() * 42, x = k * 82 + off, y = r * rh + 3, h = rh - 7;
        g.fillStyle = `hsl(${36 + D() * 24},${4 + D() * 9}%,${26 + D() * 22}%)`;
        g.beginPath();
        g.moveTo(x + 5, y); g.lineTo(x + w - 6, y + 2); g.lineTo(x + w, y + h - 5);
        g.lineTo(x + 2, y + h); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(18,18,16,.6)'; g.lineWidth = 2; g.stroke();
        for (let i = 0; i < 22; i++) {
          g.fillStyle = `rgba(${180 + D() * 50 | 0},${176 + D() * 46 | 0},${160 + D() * 40 | 0},${(.03 + D() * .11).toFixed(3)})`;
          g.fillRect(x + 6 + D() * (w - 14), y + 4 + D() * (h - 9), 1 + D() * 3, 1 + D() * 2);
        }
        g.strokeStyle = 'rgba(210,206,190,.13)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x + 6, y + 2); g.lineTo(x + w - 7, y + 3); g.stroke();
      }
    }
    return c;
  }

  function endgrainTexture() {
    const SZ = 256, C = SZ / 2, c = cv(SZ), g = c.getContext('2d');
    g.fillStyle = '#d8b98c'; g.fillRect(0, 0, SZ, SZ);
    for (let r = 9; r < C * 1.45; r += 4 + D() * 5) {
      g.strokeStyle = `rgba(${70 + D() * 40 | 0},${46 + D() * 26 | 0},${26 + D() * 18 | 0},${(.50 + D() * .34).toFixed(3)})`;
      g.lineWidth = 1.8 + D() * 2.6;
      g.beginPath();
      for (let a = 0; a <= 64; a++) {
        const ang = a / 64 * 6.2832;
        const rr = r * (1 + .035 * Math.sin(ang * 5 + r * .1) + .02 * Math.sin(ang * 11));
        const x = C + Math.cos(ang) * rr, y = C + Math.sin(ang) * rr * .96;
        a ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.closePath(); g.stroke();
    }
    g.fillStyle = 'rgba(70,48,28,.8)'; g.beginPath(); g.arc(C, C, 5, 0, 6.2832); g.fill();
    for (let k = 0; k < 4; k++) {
      const a = D() * 6.2832;
      g.strokeStyle = 'rgba(60,40,24,.42)'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(C, C); g.lineTo(C + Math.cos(a) * C * 1.3, C + Math.sin(a) * C * 1.3); g.stroke();
    }
    return c;
  }

  function grassTexture() {
    const SZ = 256, c = cv(SZ), g = c.getContext('2d');
    g.clearRect(0, 0, SZ, SZ);
    for (let i = 0; i < 34; i++) {
      const x = 18 + D() * (SZ - 36), h = 70 + D() * 170, w = 4 + D() * 9, bend = drnd(-34, 34);
      const grd = g.createLinearGradient(x, SZ, x, SZ - h);
      grd.addColorStop(0, `hsla(${86 + D() * 30},${38 + D() * 22}%,${18 + D() * 10}%,1)`);
      grd.addColorStop(1, `hsla(${78 + D() * 40},${46 + D() * 22}%,${42 + D() * 20}%,1)`);
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(x - w, SZ);
      g.quadraticCurveTo(x - w * .4 + bend * .35, SZ - h * .55, x + bend, SZ - h);
      g.quadraticCurveTo(x + w * .4 + bend * .35, SZ - h * .55, x + w, SZ);
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(220,240,180,.22)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, SZ); g.quadraticCurveTo(x + bend * .35, SZ - h * .5, x + bend, SZ - h); g.stroke();
    }
    return c;
  }

  function cloudTexture() {
    const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), im = g.createImageData(W, H), d = im.data;
    const hn = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    const pvn = (x, y, p) => {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const m = n => ((n % p) + p) % p;
      const a = hn(m(ix), iy), b = hn(m(ix + 1), iy), e = hn(m(ix), iy + 1), f = hn(m(ix + 1), iy + 1);
      const t0 = a + (b - a) * ux, t1 = e + (f - e) * ux;
      return t0 + (t1 - t0) * uy;
    };
    const pfbm = (u, v, oct) => {
      let s = 0, amp = .55, fr = 6;
      for (let i = 0; i < oct; i++) { s += amp * pvn(u * fr, v * fr * .55, fr); fr *= 2; amp *= .5; }
      return s;
    };
    for (let j = 0; j < H; j++) {
      const v = j / (H - 1), lat = Math.abs(v - .5) * 2, band = .45 + .55 * (1 - Math.pow(lat, 1.35));
      for (let i = 0; i < W; i++) {
        const u = i / W;
        const n = pfbm(u, v, 4), n2 = pfbm(u + 2.2 / W, v + 2.2 / H, 3), fine = pvn(u * 96, v * 52, 96);
        const dens = Math.max(0, Math.min(1, (n - .385) / .24)) * band;
        const light = Math.max(0, Math.min(1, .5 + (n - n2) * 7));
        const k = (j * W + i) * 4;
        d[k] = (dens * 255) | 0; d[k + 1] = (light * 255) | 0; d[k + 2] = (fine * 255) | 0; d[k + 3] = 255;
      }
    }
    g.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
    return t;
  }

  function groundDetailTexture() {
    const SZ = 512, c = cv(SZ), g = c.getContext('2d');
    g.fillStyle = '#ececec'; g.fillRect(0, 0, SZ, SZ);
    for (let i = 0; i < 90; i++) {
      const x = D() * SZ, y = D() * SZ, r = 14 + D() * 54;
      const l = (200 + D() * 46) | 0;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${l},${l},${l},${.10 + D() * .16})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.beginPath(); g.ellipse(x, y, r, r * (.55 + D() * .5), D() * Math.PI, 0, 6.2832); g.fill();
    }
    for (let i = 0; i < 1500; i++) {
      const l = 168 + D() * 88;
      g.fillStyle = `rgba(${l | 0},${(l + D() * 14) | 0},${(l * .9) | 0},${.14 + D() * .20})`;
      g.beginPath();
      g.ellipse(D() * SZ, D() * SZ, 1 + D() * 2.6, 1 + D() * 2.2, D() * 6.28, 0, 6.2832);
      g.fill();
    }
    for (let i = 0; i < 130; i++) {
      const x = D() * SZ, y = D() * SZ, len = 3 + D() * 10, a = D() * Math.PI;
      const l = (120 + D() * 54) | 0;
      g.strokeStyle = `rgba(${l},${l},${(l * .96) | 0},${.20 + D() * .22})`;
      g.lineWidth = 1.2 + D() * 1.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO;
    t.repeat.set(86, 86);
    return t;
  }

  const _logC = logTexture(), _plankC = plankTexture();
  const _shingleC = shingleTexture(), _stoneC = stoneTexture();
  return {
    leaf: leafTexture(), fern: fernTexture(), dot: softDot(), bark: barkTexture(),
    log: makeTex(_logC, 2, 1.5),            logBump: bumpFrom(_logC, 2, 1.5),
    plank: makeTex(_plankC, 1, 1),          plankBump: bumpFrom(_plankC, 1, 1),
    shingle: makeTex(_shingleC, 2, 1.2),    shingleBump: bumpFrom(_shingleC, 2, 1.2),
    stone: makeTex(_stoneC, 2, 1),          stoneBump: bumpFrom(_stoneC, 2, 1),
    endgrain: makeTex(endgrainTexture(), 1, 1),
    grass: makeTex(grassTexture(), 1, 1),
    groundDetail: groundDetailTexture(),
    cloud: cloudTexture(),
  };
}
