import * as THREE from 'three';

function pseudoNoise(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = pseudoNoise(ix, iy, seed);
  const b = pseudoNoise(ix + 1, iy, seed);
  const c = pseudoNoise(ix, iy + 1, seed);
  const d = pseudoNoise(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * smoothNoise(x * freq, y * freq, seed + i * 13);
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

export interface MarbleTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export function createMarbleTextures(
  variant: 'light' | 'dark' | 'alabaster' | 'obsidian',
  maxAnisotropy: number
): MarbleTextureSet {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  const seed =
    variant === 'light' ? 11 : variant === 'dark' ? 29 : variant === 'alabaster' ? 47 : 73;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 4.5;
      const ny = (y / size) * 4.5;
      const warp = fbm(nx, ny, seed, 4);
      const veinRaw = Math.abs(Math.sin((nx * 1.4 + ny * 0.9 + warp * 3.4) * Math.PI));
      const vein = Math.pow(1 - veinRaw, 4.5);
      const grain = fbm(nx * 3.2, ny * 3.2, seed + 100, 3);

      let r = 0;
      let g = 0;
      let b = 0;
      let bump = 128;

      if (variant === 'light') {
        const base = 205 + grain * 26;
        r = base - vein * 52;
        g = base - 4 - vein * 50;
        b = base - 12 - vein * 42;
        bump = 140 - vein * 65 + (grain - 0.5) * 35;
      } else if (variant === 'dark') {
        const base = 24 + grain * 18;
        r = base + vein * 34;
        g = base + 2 + vein * 36;
        b = base + 8 + vein * 42;
        bump = 135 - vein * 60 + (grain - 0.5) * 40;
      } else if (variant === 'alabaster') {
        const base = 222 + grain * 22;
        r = base - vein * 36;
        g = base - 6 - vein * 38;
        b = base - 18 - vein * 34;
        bump = 135 - vein * 45 + (grain - 0.5) * 28;
      } else {
        // obsidian
        const base = 20 + grain * 16;
        r = base + vein * 48;
        g = base + 1 + vein * 18;
        b = base + 6 + vein * 20;
        bump = 135 - vein * 48 + (grain - 0.5) * 32;
      }

      const idx = (y * size + x) * 4;
      cImg.data[idx] = Math.max(0, Math.min(255, r));
      cImg.data[idx + 1] = Math.max(0, Math.min(255, g));
      cImg.data[idx + 2] = Math.max(0, Math.min(255, b));
      cImg.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, bump));
      bImg.data[idx] = bv;
      bImg.data[idx + 1] = bv;
      bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

export function createFlagstoneTextures(maxAnisotropy: number): MarbleTextureSet {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = '#14161c';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, size, size);

  const rows = 4;
  const cols = 4;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cellW + offset;
      const y = r * cellH;
      const shade = 20 + Math.floor(pseudoNoise(c + 5, r + 9, 17) * 16);
      cCtx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 6})`;
      cCtx.fillRect(x + 3, y + 3, cellW - 6, cellH - 6);

      const bShade = 135 + Math.floor(pseudoNoise(c + 12, r + 3, 5) * 40);
      bCtx.fillStyle = `rgb(${bShade}, ${bShade}, ${bShade})`;
      bCtx.fillRect(x + 4, y + 4, cellW - 8, cellH - 8);
    }
  }

  // Add subtle stone pitting
  for (let i = 0; i < 1600; i++) {
    const px = pseudoNoise(i, 1, 91) * size;
    const py = pseudoNoise(i, 2, 91) * size;
    const rad = 1 + pseudoNoise(i, 3, 91) * 2.5;
    cCtx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.04)';
    cCtx.fillRect(px, py, rad, rad);
    bCtx.fillStyle = i % 2 === 0 ? 'rgba(30,30,30,0.35)' : 'rgba(220,220,220,0.2)';
    bCtx.fillRect(px, py, rad, rad);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(8, 8);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(8, 8);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMagicRingTexture(colorHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Soft outer glow ring
  const grad = ctx.createRadialGradient(cx, cy, size * 0.24, cx, cy, size * 0.48);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.5, colorHex);
  grad.addColorStop(0.85, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.42;
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Crisp primary and secondary arcane circles
  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.37, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 8 cardinal rune ticks
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * size * 0.32, cy + Math.sin(a) * size * 0.32);
    ctx.lineTo(cx + Math.cos(a) * size * 0.41, cy + Math.sin(a) * size * 0.41);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
