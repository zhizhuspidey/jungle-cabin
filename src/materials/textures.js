import * as THREE from 'three';

/* =====================================================================
   程序化贴图（canvas 生成，零外部资源）
   严格保持所有 D() / drnd() 调用顺序，确保与单文件版完全一致
   ===================================================================== */
export function createTextures({ D, drnd, MAX_ANISO }) {
  /* 新增贴图专用局部随机流：绝不消耗 D()，否则植被/小屋/湖岸的 D() 序列整体错位 */
  let _lState = 0x7f4a7c15;
  const L = () => {
    _lState = (_lState + 0x6D2B79F5) | 0;
    let t = Math.imul(_lState ^ (_lState >>> 15), 1 | _lState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const lrnd = (a, b) => a + L() * (b - a);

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
    return c;   // 返回画布：颜色贴图与凹凸贴图共用同一份像素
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

  /* 树冠叶团：三层明度的叶片叠成不规则叶团，叶隙处 alpha=0 透出天光，
     叶尖偏黄偏亮模拟次表面透射；整体保持高明度，由实例色决定最终色调 */
  function canopyTexture() {
    const SZ = 1024, C = SZ / 2, c = cv(SZ), g = c.getContext('2d');
    g.clearRect(0, 0, SZ, SZ);
    const leaf = (x, y, len, wid, rot, hue, sat, lum) => {
      g.save(); g.translate(x, y); g.rotate(rot);
      const N = 12, edge = [];
      for (let k = 0; k <= N; k++) {
        const t = k / N, w = wid * Math.sin(Math.PI * Math.pow(t, .8)) * (1 - .12 * t);
        edge.push([w, -len * t]);
      }
      g.beginPath(); g.moveTo(0, 0);
      for (let k = 1; k <= N; k++) g.lineTo(edge[k][0], edge[k][1]);
      for (let k = N; k >= 1; k--) g.lineTo(-edge[k][0], edge[k][1]);
      g.closePath();
      const grd = g.createLinearGradient(-wid, 0, wid, -len);
      grd.addColorStop(0, `hsl(${hue - 6},${sat}%,${(lum * .70).toFixed(1)}%)`);
      grd.addColorStop(.45, `hsl(${hue},${sat + 5}%,${lum.toFixed(1)}%)`);
      grd.addColorStop(1, `hsl(${hue + 16},${sat + 12}%,${Math.min(97, lum * 1.24).toFixed(1)}%)`);
      g.fillStyle = grd; g.fill();
      g.strokeStyle = `hsla(${hue - 10},${sat}%,${(lum * .48).toFixed(1)}%,.55)`; g.lineWidth = 1.6; g.stroke();
      g.strokeStyle = `hsla(${hue + 18},${sat}%,${Math.min(98, lum * 1.45).toFixed(1)}%,.60)`; g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(0, 2); g.lineTo(0, -len * .94); g.stroke();
      g.lineWidth = 1.2;
      for (let k = 1; k <= 5; k++) {
        const t = k / 6, yy = -len * t, ww = wid * Math.sin(Math.PI * Math.pow(t, .8)) * .78;
        for (const s of [-1, 1]) {
          g.beginPath(); g.moveTo(0, yy); g.lineTo(s * ww * .92, yy - len * .10); g.stroke();
        }
      }
      g.restore();
    };
    /* [数量, 半径下限, 半径上限, 亮度下限, 亮度上限, 饱和下限, 饱和上限] */
    const layers = [
      [30, .04, .30, 46, 58, 34, 44],   // 内层：深，充当叶团暗部
      [30, .12, .38, 60, 74, 40, 50],
      [24, .18, .42, 74, 90, 46, 58],   // 外层：亮，偏黄绿
    ];
    for (const [n, r0, r1, l0, l1, s0, s1] of layers) {
      for (let i = 0; i < n; i++) {
        const a = L() * Math.PI * 2, r = lrnd(r0, r1) * SZ;
        leaf(C + Math.cos(a) * r, C + Math.sin(a) * r,
          lrnd(150, 250), lrnd(56, 92), L() * Math.PI * 2,
          lrnd(84, 112), lrnd(s0, s1), lrnd(l0, l1));
      }
    }
    /* 径向遮罩：把方形卡片收成叶团轮廓，卡片四角绝不露边 */
    g.globalCompositeOperation = 'destination-in';
    const m = g.createRadialGradient(C, C, SZ * .30, C, C, SZ * .485);
    m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(.70, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = m; g.fillRect(0, 0, SZ, SZ);
    g.globalCompositeOperation = 'source-over';
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO;
    return t;
  }

  /* 落叶小簇：几片形状不一的枯叶铺在一张贴地卡片上（浅色，由实例色着色） */
  function litterTexture() {
    const SZ = 256, C = SZ / 2, c = cv(SZ), g = c.getContext('2d');
    g.clearRect(0, 0, SZ, SZ);
    for (let i = 0; i < 7; i++) {
      const a = L() * 6.2832, r = lrnd(0, .25) * SZ;
      const len = lrnd(60, 98), wid = len * lrnd(.32, .48), rot = L() * 6.2832;
      g.save(); g.translate(C + Math.cos(a) * r, C + Math.sin(a) * r); g.rotate(rot);
      g.beginPath(); g.moveTo(0, 0);
      g.bezierCurveTo(wid, -len * .22, wid * .85, -len * .78, 0, -len);
      g.bezierCurveTo(-wid * .85, -len * .78, -wid, -len * .22, 0, 0);
      g.closePath();
      const lum = lrnd(56, 78);
      g.fillStyle = `hsl(${lrnd(34, 54)},${lrnd(20, 38)}%,${lum.toFixed(1)}%)`;
      g.fill();
      g.strokeStyle = `hsla(28,40%,${(lum * .45).toFixed(1)}%,.75)`; g.lineWidth = 1.6; g.stroke();
      g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(0, -len * .05); g.lineTo(0, -len * .93); g.stroke();
      for (let k = 1; k <= 3; k++) {
        const t = k / 4, yy = -len * t;
        for (const s of [-1, 1]) {
          g.beginPath(); g.moveTo(0, yy); g.lineTo(s * wid * .62, yy - len * .12); g.stroke();
        }
      }
      g.restore();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO;
    return t;
  }

  /* 编织纹：经纬交错的草编/织物（脚垫、室内地毯共用，只用局部随机流） */
  function wovenTexture({ base, light, dark, fiber, accent, cells, border = 0 }) {
    const SZ = 256, c = cv(SZ), g = c.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, SZ, SZ);
    const cs = (SZ - border * 2) / cells;
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      const over = (i + j) % 2 === 0, x = border + i * cs, y = border + j * cs;
      g.fillStyle = accent && (j === 1 || j === cells - 2) ? accent : (over ? light : dark);
      if (over) g.fillRect(x, y + cs * .17, cs + .6, cs * .66);
      else g.fillRect(x + cs * .17, y, cs * .66, cs + .6);
      g.strokeStyle = fiber; g.lineWidth = 1;
      for (let k = 0; k < 3; k++) {
        const t = .30 + k * .20 + (L() - .5) * .10;
        g.beginPath();
        if (over) { g.moveTo(x, y + cs * t); g.lineTo(x + cs, y + cs * t); }
        else { g.moveTo(x + cs * t, y); g.lineTo(x + cs * t, y + cs); }
        g.stroke();
      }
    }
    if (border) {
      g.strokeStyle = dark; g.lineWidth = border; g.strokeRect(border / 2, border / 2, SZ - border, SZ - border);
      g.strokeStyle = fiber; g.lineWidth = 1.5; g.setLineDash([5, 4]);
      g.strokeRect(border * 1.6, border * 1.6, SZ - border * 3.2, SZ - border * 3.2); g.setLineDash([]);
    }
    return makeTex(c, 1, 1);
  }

  /* 自然石板：斑驳的整块岩石表面，无灰缝（踏石专用） */
  function slabTexture() {
    const SZ = 256, c = cv(SZ), g = c.getContext('2d');
    g.fillStyle = '#8b877d'; g.fillRect(0, 0, SZ, SZ);
    for (let i = 0; i < 46; i++) {
      const x = L() * SZ, y = L() * SZ, r = 18 + L() * 60, l = (120 + L() * 70) | 0;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${l},${l - 4},${l - 12},${(.10 + L() * .18).toFixed(3)})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.beginPath(); g.ellipse(x, y, r, r * (.5 + L() * .6), L() * Math.PI, 0, 6.2832); g.fill();
    }
    for (let i = 0; i < 900; i++) {
      const l = (96 + L() * 90) | 0;
      g.fillStyle = `rgba(${l},${l - 3},${l - 10},${(.12 + L() * .22).toFixed(3)})`;
      g.beginPath(); g.ellipse(L() * SZ, L() * SZ, 1 + L() * 2.4, 1 + L() * 2, L() * 6.2832, 0, 6.2832); g.fill();
    }
    for (let i = 0; i < 7; i++) {
      let x = L() * SZ, y = L() * SZ;
      g.strokeStyle = `rgba(40,38,34,${(.18 + L() * .22).toFixed(3)})`; g.lineWidth = 1 + L() * 1.2;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (L() - .5) * 46; y += (L() - .5) * 46; g.lineTo(x, y); }
      g.stroke();
    }
    return makeTex(c, 1, 1);
  }

  /* 自然岩石：周期性值噪声生成高度场，再派生「干花岗岩」「湿苔岩」两张漫反射与一张凹凸。
     整块连续岩面，无任何灰缝/砖块边界；只用局部随机流，不触碰 D() */
  function rockCanvases() {
    const SZ = 512;
    const hn = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    const pvn = (x, y, p) => {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const m = n => ((n % p) + p) % p;
      const a = hn(m(ix), iy), b = hn(m(ix + 1), iy), e = hn(m(ix), iy + 1), f = hn(m(ix + 1), iy + 1);
      const t0 = a + (b - a) * ux, t1 = e + (f - e) * ux;
      return t0 + (t1 - t0) * uy;
    };
    const pf = (u, v, oct, f0) => {
      let s = 0, amp = .5, fr = f0;
      for (let i = 0; i < oct; i++) { s += amp * pvn(u * fr, v * fr, fr); fr *= 2; amp *= .5; }
      return s;
    };
    const cA = cv(SZ), cB = cv(SZ), cH = cv(SZ);
    const gA = cA.getContext('2d'), gB = cB.getContext('2d'), gH = cH.getContext('2d');
    const iA = gA.createImageData(SZ, SZ), iB = gB.createImageData(SZ, SZ), iH = gH.createImageData(SZ, SZ);
    const dA = iA.data, dB = iB.data, dH = iH.data;
    for (let j = 0; j < SZ; j++) {
      const v = j / SZ;
      for (let i = 0; i < SZ; i++) {
        const u = i / SZ, k = (j * SZ + i) * 4;
        const big = pf(u, v, 4, 4);
        const mid = pf(u + .37, v + .11, 4, 16);
        const fine = pf(u + .71, v + .53, 3, 64);
        const tint = pf(u + .13, v + .57, 3, 6);
        const spk = hn(i * 1.7 + 3.1, j * 2.3 + 7.7);          // 矿物颗粒：长石亮斑 / 云母暗点
        const crack = Math.abs(pf(u + .19, v + .83, 3, 8) - .5);
        const ck = Math.max(0, 1 - crack * 30);                // 裂隙（脊线）
        const h = Math.max(0, Math.min(1, big * .46 + mid * .32 + fine * .22 - ck * .42));

        let l = 92 + big * 78 + (mid - .5) * 52 + (fine - .5) * 34;
        let r = l * (1.00 + (tint - .5) * .10), g = l * .985, b = l * (.94 - (tint - .5) * .10);
        if (spk > .962) { const w = 196 + (spk - .962) * 1400; r = w; g = w * .98; b = w * .94; }
        else if (spk < .042) { r = g = b = 34 + spk * 300; }
        const cd = 1 - ck * .58;
        r *= cd; g *= cd; b *= cd;
        dA[k] = Math.min(255, r); dA[k + 1] = Math.min(255, g); dA[k + 2] = Math.min(255, b); dA[k + 3] = 255;

        /* 湿苔岩：整体压暗偏冷，苔斑沿低洼与裂隙生长 */
        const mossN = pf(u + .52, v + .29, 4, 7);
        const moss = Math.max(0, Math.min(1, (mossN - .46) / .16)) * (.55 + .45 * (1 - h));
        const ml = .70 + (fine - .5) * .5;
        let r2 = r * .60 * ml, g2 = g * .63 * ml, b2 = b * .68 * ml;
        const mr = 44 + fine * 40, mg = 78 + fine * 52, mb = 28 + fine * 22;
        r2 += (mr - r2) * moss * .88; g2 += (mg - g2) * moss * .88; b2 += (mb - b2) * moss * .88;
        dB[k] = Math.min(255, r2); dB[k + 1] = Math.min(255, g2); dB[k + 2] = Math.min(255, b2); dB[k + 3] = 255;

        const hv = (h * 255) | 0;
        dH[k] = dH[k + 1] = dH[k + 2] = hv; dH[k + 3] = 255;
      }
    }
    gA.putImageData(iA, 0, 0); gB.putImageData(iB, 0, 0); gH.putImageData(iH, 0, 0);
    return { dry: cA, moss: cB, height: cH };
  }

  /* 睡莲叶脉：放射主脉 + 分叉细脉 + 同心环纹（叶面几何自带 V 形缺口，贴图不需 alpha） */
  function lilyPadTexture() {
    const SZ = 256, C = SZ / 2, c = cv(SZ), g = c.getContext('2d');
    const gr = g.createRadialGradient(C, C, 0, C, C, C);
    gr.addColorStop(0, '#6f9a48'); gr.addColorStop(.5, '#55823c');
    gr.addColorStop(.88, '#43702f'); gr.addColorStop(1, '#2c4f20');
    g.fillStyle = gr; g.fillRect(0, 0, SZ, SZ);
    for (let i = 0; i < 60; i++) {
      const a = L() * 6.2832, r = Math.sqrt(L()) * C;
      g.fillStyle = `hsla(${84 + L() * 26 | 0},${34 + L() * 20 | 0}%,${26 + L() * 30 | 0}%,${(.05 + L() * .10).toFixed(3)})`;
      g.beginPath(); g.ellipse(C + Math.cos(a) * r, C + Math.sin(a) * r, 4 + L() * 16, 3 + L() * 10, L() * 3.14, 0, 6.2832); g.fill();
    }
    const NV = 22;
    for (let k = 0; k < NV; k++) {
      const a = k / NV * 6.2832 + lrnd(-.05, .05), bend = lrnd(-.07, .07);
      g.strokeStyle = `hsla(86,40%,${(60 + L() * 14) | 0}%,${(.34 + L() * .26).toFixed(3)})`;
      g.lineWidth = 1.4 + L() * 1.5;
      g.beginPath(); g.moveTo(C + Math.cos(a) * 5, C + Math.sin(a) * 5);
      g.quadraticCurveTo(C + Math.cos(a + bend) * C * .55, C + Math.sin(a + bend) * C * .55,
        C + Math.cos(a) * C * .97, C + Math.sin(a) * C * .97); g.stroke();
      g.lineWidth = .9;
      for (const s of [-1, 1]) {
        const t = lrnd(.45, .7), a2 = a + s * lrnd(.10, .18);
        g.beginPath();
        g.moveTo(C + Math.cos(a + bend * t) * C * t, C + Math.sin(a + bend * t) * C * t);
        g.lineTo(C + Math.cos(a2) * C * .93, C + Math.sin(a2) * C * .93); g.stroke();
      }
    }
    for (let r = 16; r < C; r += 8 + L() * 7) {
      g.strokeStyle = `rgba(26,54,18,${(.07 + L() * .08).toFixed(3)})`; g.lineWidth = 1;
      g.beginPath(); g.arc(C, C, r, 0, 6.2832); g.stroke();
    }
    g.strokeStyle = 'rgba(20,44,14,.55)'; g.lineWidth = 5;
    g.beginPath(); g.arc(C, C, C - 2, 0, 6.2832); g.stroke();
    g.fillStyle = 'rgba(196,214,120,.35)';
    g.beginPath(); g.arc(C, C, 5, 0, 6.2832); g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO;
    return t;
  }

  /* 麻绳：斜向捻纹 */
  function ropeTexture() {    const SZ = 64, c = cv(SZ), g = c.getContext('2d');
    g.fillStyle = '#b39664'; g.fillRect(0, 0, SZ, SZ);
    for (let i = -SZ; i < SZ * 2; i += 8) {
      g.strokeStyle = 'rgba(66,46,22,.55)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + SZ, SZ); g.stroke();
      g.strokeStyle = 'rgba(255,238,200,.22)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(i + 4, 0); g.lineTo(i + 4 + SZ, SZ); g.stroke();
    }
    return makeTex(c, 10, 2);
  }

  /* 图集贴图：各分区靠 uv 内缩避开 mipmap 串色，wrap 用默认的 Clamp */
  function atlasTex(c) {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO;
    return t;
  }

  /* 蝴蝶翅：前翅（+u 侧）+ 后翅（-u 侧）连成一对，翅根在画布顶边中点（v=1），
     翅脉自根部放射到外缘。底色近白 → 由实例色着色；翅形之外 alpha=0 */
  function butterflyWingTexture() {
    const SZ = 256, c = cv(SZ), g = c.getContext('2d');
    g.clearRect(0, 0, SZ, SZ);
    const fore = [128, 6, 196, 4, 246, 52, 250, 128, 252, 176, 222, 204, 186, 196, 158, 190, 140, 140, 128, 6];
    const hind = [128, 6, 64, 8, 16, 60, 10, 132, 6, 184, 40, 216, 82, 210, 108, 204, 120, 150, 128, 6];
    const veins = [
      [[250, 128], [246, 150], [236, 172], [220, 188], [200, 196], [176, 192]],
      [[10, 132], [14, 156], [26, 180], [46, 200], [70, 210], [96, 206]],
    ];
    [fore, hind].forEach((p, wi) => {
      g.beginPath();
      g.moveTo(p[0], p[1]);
      g.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]);
      g.bezierCurveTo(p[8], p[9], p[10], p[11], p[12], p[13]);
      g.bezierCurveTo(p[14], p[15], p[16], p[17], p[18], p[19]);
      g.closePath();
      const gr = g.createRadialGradient(128, 6, 6, 128, 6, 236);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(.50, '#f6f2ea');
      gr.addColorStop(.82, '#e2d6cc');
      gr.addColorStop(1, '#8c7a78');
      g.fillStyle = gr; g.fill();
      g.save(); g.clip();
      /* 翅脉：自翅根放射，靠近外缘处分叉 */
      g.lineCap = 'round';
      for (const [ex, ey] of veins[wi]) {
        const mx = (128 + ex) / 2 + (wi === 0 ? 10 : -10), my = (6 + ey) / 2 - 14;
        g.strokeStyle = 'rgba(46,34,38,.60)'; g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(128, 8); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
        g.strokeStyle = 'rgba(46,34,38,.34)'; g.lineWidth = 1.2;
        for (const s of [-1, 1]) {
          g.beginPath(); g.moveTo(mx, my);
          g.quadraticCurveTo((mx + ex) / 2 + s * 9, (my + ey) / 2, ex + s * 7, ey - 9); g.stroke();
        }
      }
      /* 外缘深色带 + 眼斑 */
      g.strokeStyle = 'rgba(40,28,32,.72)'; g.lineWidth = 16;
      g.beginPath();
      g.moveTo(p[6], p[7]); g.bezierCurveTo(p[8], p[9], p[10], p[11], p[12], p[13]); g.stroke();
      g.fillStyle = 'rgba(34,24,28,.62)';
      for (let k = 0; k < 3; k++) {
        const t = .22 + k * .30;
        const sx = p[6] + (p[12] - p[6]) * t + (wi === 0 ? -24 : 24), sy = p[7] + (p[13] - p[7]) * t - 8;
        g.beginPath(); g.ellipse(sx, sy, 6.5, 5.2, 0, 0, 6.2832); g.fill();
      }
      g.restore();
      g.strokeStyle = 'rgba(30,22,26,.85)'; g.lineWidth = 2.5; g.stroke();
    });
    return atlasTex(c);
  }

  /* 蜻蜓翅：细长透明翅，翅根在画布顶边中点（v=1）；半透明翅膜 + 深色主脉/横脉 + 翅痣 */
  function dragonflyWingTexture() {
    const W = 64, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    g.beginPath();
    g.moveTo(32, 4);
    g.bezierCurveTo(52, 28, 60, 118, 54, 198);
    g.bezierCurveTo(50, 234, 41, 251, 32, 251);
    g.bezierCurveTo(23, 251, 14, 234, 10, 198);
    g.bezierCurveTo(4, 118, 12, 28, 32, 4);
    g.closePath();
    g.fillStyle = 'rgba(255,255,255,.46)'; g.fill();
    g.save(); g.clip();
    g.strokeStyle = 'rgba(26,36,42,.80)'; g.lineWidth = 1.6;
    for (const dx of [-9, 0, 9]) {
      g.beginPath(); g.moveTo(32, 6); g.lineTo(32 + dx, 248); g.stroke();
    }
    g.lineWidth = 1;
    for (let y = 18; y < 246; y += 9) {
      g.beginPath(); g.moveTo(6, y); g.lineTo(58, y + 3); g.stroke();
    }
    g.restore();
    g.strokeStyle = 'rgba(22,30,36,.90)'; g.lineWidth = 2.4; g.stroke();
    g.fillStyle = 'rgba(24,30,34,.92)';
    g.beginPath(); g.ellipse(44, 196, 5, 9, .12, 0, 6.2832); g.fill();
    return atlasTex(c);
  }

  /* 柴火图集：左半 = 树皮（v 沿柴长），右上 = 木心断面年轮，右下 = 顺纹劈面 */
  function firewoodAtlas() {
    const SZ = 256, c = cv(SZ), g = c.getContext('2d');
    const clip = (x, y, w, h) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); };
    /* 左半：树皮 */
    g.fillStyle = '#4d3b29'; g.fillRect(0, 0, 128, SZ);
    clip(0, 0, 128, SZ);
    for (let i = 0; i < 110; i++) {
      const x = L() * 128, y = L() * SZ, h = 28 + L() * 96;
      g.strokeStyle = `rgba(${22 + L() * 26 | 0},${15 + L() * 18 | 0},${9 + L() * 12 | 0},${(.24 + L() * .40).toFixed(3)})`;
      g.lineWidth = 1 + L() * 3.2;
      g.beginPath(); g.moveTo(x, y);
      g.bezierCurveTo(x + lrnd(-4, 4), y + h * .3, x + lrnd(-5, 5), y + h * .7, x + lrnd(-3, 3), y + h); g.stroke();
      g.strokeStyle = `rgba(${168 + L() * 50 | 0},${138 + L() * 40 | 0},${100 + L() * 30 | 0},${(.05 + L() * .12).toFixed(3)})`;
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(x + 3, y); g.lineTo(x + lrnd(0, 4), y + h); g.stroke();
    }
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(${70 + L() * 40 | 0},${92 + L() * 46 | 0},${44 + L() * 26 | 0},${(.05 + L() * .14).toFixed(3)})`;
      g.beginPath(); g.ellipse(L() * 128, L() * SZ, 3 + L() * 12, 3 + L() * 9, L() * 3, 0, 6.2832); g.fill();
    }
    g.restore();
    /* 右上：木心断面 */
    g.fillStyle = '#d2b083'; g.fillRect(128, 0, 128, 128);
    clip(128, 0, 128, 128);
    for (let r = 5; r < 92; r += 4 + L() * 5) {
      g.strokeStyle = `rgba(${74 + L() * 40 | 0},${48 + L() * 26 | 0},${26 + L() * 18 | 0},${(.46 + L() * .34).toFixed(3)})`;
      g.lineWidth = 1.5 + L() * 2.2;
      g.beginPath();
      for (let a = 0; a <= 48; a++) {
        const ang = a / 48 * 6.2832, rr = r * (1 + .04 * Math.sin(ang * 5 + r * .1) + .02 * Math.sin(ang * 11));
        const x = 192 + Math.cos(ang) * rr, y = 64 + Math.sin(ang) * rr;
        a ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.closePath(); g.stroke();
    }
    for (let k = 0; k < 5; k++) {
      const a = L() * 6.2832;
      g.strokeStyle = 'rgba(58,38,22,.46)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(192, 64); g.lineTo(192 + Math.cos(a) * 96, 64 + Math.sin(a) * 96); g.stroke();
    }
    g.fillStyle = 'rgba(70,46,26,.82)'; g.beginPath(); g.arc(192, 64, 4, 0, 6.2832); g.fill();
    g.restore();
    /* 右下：顺纹劈面 */
    g.fillStyle = '#c8a676'; g.fillRect(128, 128, 128, 128);
    clip(128, 128, 128, 128);
    for (let i = 0; i < 90; i++) {
      const x = 128 + L() * 128, y = 128 + L() * 128, h = 30 + L() * 90;
      g.strokeStyle = `rgba(${104 + L() * 40 | 0},${74 + L() * 30 | 0},${40 + L() * 22 | 0},${(.14 + L() * .26).toFixed(3)})`;
      g.lineWidth = .8 + L() * 2.2;
      g.beginPath(); g.moveTo(x, y);
      g.bezierCurveTo(x + lrnd(-3, 3), y + h * .3, x + lrnd(-4, 4), y + h * .7, x + lrnd(-2, 2), y + h); g.stroke();
      g.strokeStyle = `rgba(244,224,184,${(.08 + L() * .14).toFixed(3)})`;
      g.lineWidth = .9;
      g.beginPath(); g.moveTo(x + 2, y); g.lineTo(x + lrnd(0, 3), y + h); g.stroke();
    }
    g.restore();
    return atlasTex(c);
  }

  /* 蘑菇图集：左 3/4 = 伞盖（红褐底 + 奶白斑点，u 绕伞盖一周），右 1/4 = 菌柄/菌褶的素奶白 */
  function shroomAtlas() {
    const SZ = 256, c = cv(SZ), g = c.getContext('2d');
    g.fillStyle = '#a53426'; g.fillRect(0, 0, 192, SZ);
    g.save(); g.beginPath(); g.rect(0, 0, 192, SZ); g.clip();
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(${60 + L() * 40 | 0},${14 + L() * 16 | 0},${10 + L() * 12 | 0},${(.06 + L() * .12).toFixed(3)})`;
      g.beginPath(); g.ellipse(L() * 192, L() * SZ, 8 + L() * 26, 6 + L() * 18, L() * 3.14, 0, 6.2832); g.fill();
    }
    for (let i = 0; i < 46; i++) {
      const x = L() * 192, y = L() * SZ, r = 5 + L() * 11;
      g.fillStyle = `rgba(${246 + L() * 8 | 0},${238 + L() * 10 | 0},${222 + L() * 14 | 0},${(.88 + L() * .12).toFixed(3)})`;
      g.beginPath(); g.ellipse(x, y, r, r * (.62 + L() * .34), L() * 3.14, 0, 6.2832); g.fill();
    }
    g.restore();
    g.fillStyle = '#efe3cf'; g.fillRect(192, 0, 64, SZ);
    g.save(); g.beginPath(); g.rect(192, 0, 64, SZ); g.clip();
    for (let i = 0; i < 30; i++) {
      const x = 192 + L() * 64, y = L() * SZ, h = 20 + L() * 70;
      g.strokeStyle = `rgba(${176 + L() * 30 | 0},${150 + L() * 26 | 0},${112 + L() * 24 | 0},${(.14 + L() * .22).toFixed(3)})`;
      g.lineWidth = 1 + L() * 1.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + lrnd(-2, 2), y + h); g.stroke();
    }
    g.restore();
    return atlasTex(c);
  }

  /* 软木握柄：浅褐底 + 深色颗粒 + 几道横向压痕（u 绕握柄一周，v 沿竿身） */
  function corkTexture() {
    const SZ = 64, c = cv(SZ), g = c.getContext('2d');
    g.fillStyle = '#c59c6b'; g.fillRect(0, 0, SZ, SZ);
    for (let i = 0; i < 150; i++) {
      const r = lrnd(.6, 2.2);
      g.fillStyle = `rgba(${lrnd(88, 138) | 0},${lrnd(58, 94) | 0},${lrnd(32, 56) | 0},${lrnd(.25, .60).toFixed(3)})`;
      g.beginPath(); g.ellipse(L() * SZ, L() * SZ, r, r * lrnd(.6, 1.4), L() * 3.1416, 0, 6.2832); g.fill();
    }
    for (let i = 0; i < 4; i++) {
      const y = lrnd(4, SZ - 4);
      g.strokeStyle = 'rgba(70,46,26,.34)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, y); g.lineTo(SZ, y + lrnd(-2, 2)); g.stroke();
    }
    return makeTex(c, 1, 2);
  }

  const _logC = logTexture(), _plankC = plankTexture();
  const _shingleC = shingleTexture(), _stoneC = stoneTexture();
  const _rockC = rockCanvases();
  return {
    leaf: leafTexture(), fern: fernTexture(), dot: softDot(),
    /* 树皮画布在原位取用：颜色贴图与凹凸贴图同源，D() 顺序不变 */
    ...(() => { const c = barkTexture(); return { bark: makeTex(c, 2, 3), barkBump: bumpFrom(c, 2, 3) }; })(),
    log: makeTex(_logC, 2, 1.5),            logBump: bumpFrom(_logC, 2, 1.5),
    plank: makeTex(_plankC, 1, 1),          plankBump: bumpFrom(_plankC, 1, 1),
    shingle: makeTex(_shingleC, 2, 1.2),    shingleBump: bumpFrom(_shingleC, 2, 1.2),
    stone: makeTex(_stoneC, 2, 1),          stoneBump: bumpFrom(_stoneC, 2, 1),
    endgrain: makeTex(endgrainTexture(), 1, 1),
    grass: makeTex(grassTexture(), 1, 1),
    groundDetail: groundDetailTexture(),
    cloud: cloudTexture(),
    canopy: canopyTexture(),
    litter: litterTexture(),
    /* 新增三种装饰贴图：只用局部随机流 L()，不影响上面任何 D() 序列 */
    woven: wovenTexture({ base: '#b09460', light: '#c8ab72', dark: '#9a7d4a', fiber: 'rgba(255,240,200,.22)', cells: 22 }),
    rug: wovenTexture({
      base: '#6f3526', light: '#8b4632', dark: '#5b2b1d', fiber: 'rgba(255,220,180,.18)',
      accent: '#c7a15a', cells: 16, border: 12,
    }),
    slab: slabTexture(),
    /* 第 5 批新增：自然花岗岩 / 湿苔岩 / 睡莲叶脉 / 麻绳（局部随机流，不影响任何 D() 序列） */
    rock: makeTex(_rockC.dry, 1, 1),       rockBump: bumpFrom(_rockC.height, 1, 1),
    mossRock: makeTex(_rockC.moss, 1, 1),
    lilyPad: lilyPadTexture(),
    rope: ropeTexture(),
    /* 第 6 批新增：蝴蝶/蜻蜓翅脉 alpha、柴火图集、蘑菇图集（局部随机流，不影响任何 D() 序列） */
    butterflyWing: butterflyWingTexture(),
    dragonflyWing: dragonflyWingTexture(),
    firewood: firewoodAtlas(),
    shroom: shroomAtlas(),
    cork: corkTexture(),
  };
}
