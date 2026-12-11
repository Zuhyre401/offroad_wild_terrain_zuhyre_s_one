import * as THREE from 'three';
import { mulberry32 } from './noise';

export interface ProceduralTextureSet {
  terrainDetailMap: THREE.CanvasTexture;
  terrainRoughnessMap: THREE.CanvasTexture;
  terrainNormalMap: THREE.CanvasTexture;
  waterNormalMap: THREE.CanvasTexture;
  tireTreadMap: THREE.CanvasTexture;
  tireBumpMap: THREE.CanvasTexture;
  dashboardGaugeMap: THREE.CanvasTexture;
  grilleMeshMap: THREE.CanvasTexture;
  checkerPlateMap: THREE.CanvasTexture;
  paintFlakeNormalMap: THREE.CanvasTexture;
  mudSplatterMask: THREE.CanvasTexture;
  brakeRotorMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const rand = mulberry32(90210);

  // 1. Terrain micro-detail albedo, roughness & tangent-space normal maps (tileable 512x512)
  const size = 512;
  const terrainCanvas = document.createElement('canvas');
  terrainCanvas.width = size;
  terrainCanvas.height = size;
  const tCtx = terrainCanvas.getContext('2d')!;
  tCtx.fillStyle = '#cfcfcf';
  tCtx.fillRect(0, 0, size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  const heightField = new Float32Array(size * size);

  for (let i = 0; i < 8500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const patch = 1.5 + rand() * 5.0;
    const v = Math.floor(168 + (rand() - 0.5) * 78);
    tCtx.fillStyle = `rgb(${v},${v},${v})`;
    tCtx.fillRect(x, y, patch, patch);

    const rv = Math.floor(195 + (rand() - 0.5) * 52);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, patch, patch);

    const px = Math.floor(x) % size;
    const py = Math.floor(y) % size;
    heightField[py * size + px] += (rand() - 0.5) * 0.8;
  }

  // Tileable pebble/stone flecks & micro-relief height contribution
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 1.4 + rand() * 4.2;
    const shade = Math.floor(125 + rand() * 90);
    tCtx.fillStyle = `rgba(${shade},${shade},${shade},0.48)`;
    tCtx.beginPath();
    tCtx.arc(x, y, rad, 0, Math.PI * 2);
    tCtx.fill();

    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const rInt = Math.ceil(rad);
    for (let dy = -rInt; dy <= rInt; dy++) {
      for (let dx = -rInt; dx <= rInt; dx++) {
        const d = Math.hypot(dx, dy);
        if (d <= rad) {
          const wx = (ix + dx + size) % size;
          const wy = (iy + dy + size) % size;
          heightField[wy * size + wx] += (1 - d / rad) * 0.9;
        }
      }
    }
  }

  // Build seamless multi-frequency waves into heightField for subtle ground grain
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ax = (x / size) * Math.PI * 2;
      const ay = (y / size) * Math.PI * 2;
      const grain =
        Math.sin(ax * 6 + ay * 3) * 0.25 +
        Math.cos(ax * 11 - ay * 9) * 0.16 +
        Math.sin(ax * 23 + ay * 19) * 0.1;
      heightField[y * size + x] += grain;
    }
  }

  // Convert heightField -> RGB tangent-space normal map
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const strength = 2.4;
  for (let y = 0; y < size; y++) {
    const yU = (y - 1 + size) % size;
    const yD = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xL = (x - 1 + size) % size;
      const xR = (x + 1) % size;
      const dX = (heightField[y * size + xR] - heightField[y * size + xL]) * strength;
      const dY = (heightField[yD * size + x] - heightField[yU * size + x]) * strength;
      const inv = 1 / Math.sqrt(dX * dX + dY * dY + 1);
      const nx = -dX * inv;
      const ny = -dY * inv;
      const nz = inv;
      const p = (y * size + x) * 4;
      nImg.data[p] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[p + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const terrainDetailMap = new THREE.CanvasTexture(terrainCanvas);
  terrainDetailMap.colorSpace = THREE.SRGBColorSpace;
  terrainDetailMap.wrapS = THREE.RepeatWrapping;
  terrainDetailMap.wrapT = THREE.RepeatWrapping;
  terrainDetailMap.repeat.set(160, 160);
  terrainDetailMap.anisotropy = maxAnisotropy;

  const terrainRoughnessMap = new THREE.CanvasTexture(roughCanvas);
  terrainRoughnessMap.wrapS = THREE.RepeatWrapping;
  terrainRoughnessMap.wrapT = THREE.RepeatWrapping;
  terrainRoughnessMap.repeat.set(160, 160);
  terrainRoughnessMap.anisotropy = maxAnisotropy;

  const terrainNormalMap = new THREE.CanvasTexture(normCanvas);
  terrainNormalMap.wrapS = THREE.RepeatWrapping;
  terrainNormalMap.wrapT = THREE.RepeatWrapping;
  terrainNormalMap.repeat.set(160, 160);
  terrainNormalMap.anisotropy = maxAnisotropy;

  // 2. Seamless animated water normal map (256x256 tileable multi-wave ripples)
  const wSize = 256;
  const waterNormCanvas = document.createElement('canvas');
  waterNormCanvas.width = wSize;
  waterNormCanvas.height = wSize;
  const wnCtx = waterNormCanvas.getContext('2d')!;
  const wnImg = wnCtx.createImageData(wSize, wSize);
  const wHeights = new Float32Array(wSize * wSize);
  for (let y = 0; y < wSize; y++) {
    for (let x = 0; x < wSize; x++) {
      const u = (x / wSize) * Math.PI * 2;
      const v = (y / wSize) * Math.PI * 2;
      wHeights[y * wSize + x] =
        Math.sin(u * 4 + v * 2) * 0.45 +
        Math.cos(u * 7 - v * 5) * 0.32 +
        Math.sin(u * 13 + v * 11) * 0.2 +
        Math.cos(u * 19 - v * 17) * 0.12;
    }
  }
  for (let y = 0; y < wSize; y++) {
    const yU = (y - 1 + wSize) % wSize;
    const yD = (y + 1) % wSize;
    for (let x = 0; x < wSize; x++) {
      const xL = (x - 1 + wSize) % wSize;
      const xR = (x + 1) % wSize;
      const dX = (wHeights[y * wSize + xR] - wHeights[y * wSize + xL]) * 1.45;
      const dY = (wHeights[yD * wSize + x] - wHeights[yU * wSize + x]) * 1.45;
      const inv = 1 / Math.sqrt(dX * dX + dY * dY + 1);
      const p = (y * wSize + x) * 4;
      wnImg.data[p] = Math.round((-dX * inv * 0.5 + 0.5) * 255);
      wnImg.data[p + 1] = Math.round((-dY * inv * 0.5 + 0.5) * 255);
      wnImg.data[p + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      wnImg.data[p + 3] = 255;
    }
  }
  wnCtx.putImageData(wnImg, 0, 0);
  const waterNormalMap = new THREE.CanvasTexture(waterNormCanvas);
  waterNormalMap.wrapS = THREE.RepeatWrapping;
  waterNormalMap.wrapT = THREE.RepeatWrapping;
  waterNormalMap.repeat.set(34, 34);
  waterNormalMap.anisotropy = maxAnisotropy;

  // 3. Off-road mud-terrain tire tread texture (albedo + bump)
  const tireCanvas = document.createElement('canvas');
  tireCanvas.width = 256;
  tireCanvas.height = 512;
  const tireCtx = tireCanvas.getContext('2d')!;
  tireCtx.fillStyle = '#141617';
  tireCtx.fillRect(0, 0, 256, 512);

  const tireBumpCanvas = document.createElement('canvas');
  tireBumpCanvas.width = 256;
  tireBumpCanvas.height = 512;
  const tbCtx = tireBumpCanvas.getContext('2d')!;
  tbCtx.fillStyle = '#242424';
  tbCtx.fillRect(0, 0, 256, 512);

  const rows = 20;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    // Chunky shoulder chevron lugs
    tireCtx.fillStyle = '#272b2d';
    tbCtx.fillStyle = '#f2f2f2';
    tireCtx.fillRect(6, y + 2, 62, rowH - 7);
    tbCtx.fillRect(6, y + 2, 62, rowH - 7);

    tireCtx.fillRect(188, y + 2, 62, rowH - 7);
    tbCtx.fillRect(188, y + 2, 62, rowH - 7);

    // Center alternating staggered tread blocks
    const offset = r % 2 === 0 ? 0 : rowH * 0.5;
    tireCtx.fillRect(78, (y + offset) % 512, 44, rowH * 0.66);
    tbCtx.fillRect(78, (y + offset) % 512, 44, rowH * 0.66);

    tireCtx.fillRect(134, (y + rowH * 0.5 - offset + 512) % 512, 44, rowH * 0.66);
    tbCtx.fillRect(134, (y + rowH * 0.5 - offset + 512) % 512, 44, rowH * 0.66);
  }

  const tireTreadMap = new THREE.CanvasTexture(tireCanvas);
  tireTreadMap.colorSpace = THREE.SRGBColorSpace;
  tireTreadMap.wrapS = THREE.RepeatWrapping;
  tireTreadMap.wrapT = THREE.RepeatWrapping;
  tireTreadMap.repeat.set(1, 3);
  tireTreadMap.anisotropy = maxAnisotropy;

  const tireBumpMap = new THREE.CanvasTexture(tireBumpCanvas);
  tireBumpMap.wrapS = THREE.RepeatWrapping;
  tireBumpMap.wrapT = THREE.RepeatWrapping;
  tireBumpMap.repeat.set(1, 3);

  // 4. Cockpit 4-dial analog Land Cruiser instrument cluster backdrop (live 3D needles sit in front!)
  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 512;
  dashCanvas.height = 192;
  const dCtx = dashCanvas.getContext('2d')!;
  dCtx.fillStyle = '#0c100e';
  dCtx.fillRect(0, 0, 512, 192);

  dCtx.strokeStyle = '#27302b';
  dCtx.lineWidth = 4;
  dCtx.strokeRect(4, 4, 504, 184);

  const drawDialFace = (
    cx: number,
    cy: number,
    rad: number,
    label: string,
    ticks: number,
    staticNeedleAngle: number | null,
  ) => {
    dCtx.fillStyle = '#101614';
    dCtx.beginPath();
    dCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    dCtx.fill();

    dCtx.strokeStyle = '#47544c';
    dCtx.lineWidth = 3;
    dCtx.beginPath();
    dCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    dCtx.stroke();

    for (let i = 0; i <= ticks; i++) {
      const a = Math.PI * 0.75 + (i / ticks) * Math.PI * 1.5;
      const x1 = cx + Math.cos(a) * (rad - 11);
      const y1 = cy + Math.sin(a) * (rad - 11);
      const x2 = cx + Math.cos(a) * (rad - 3);
      const y2 = cy + Math.sin(a) * (rad - 3);
      dCtx.strokeStyle = i >= ticks - 2 ? '#e0523c' : '#c4d1ca';
      dCtx.lineWidth = 2;
      dCtx.beginPath();
      dCtx.moveTo(x1, y1);
      dCtx.lineTo(x2, y2);
      dCtx.stroke();
    }

    if (staticNeedleAngle !== null) {
      dCtx.strokeStyle = '#f59e0b';
      dCtx.lineWidth = 3;
      dCtx.beginPath();
      dCtx.moveTo(cx, cy);
      dCtx.lineTo(cx + Math.cos(staticNeedleAngle) * (rad - 12), cy + Math.sin(staticNeedleAngle) * (rad - 12));
      dCtx.stroke();
    }

    dCtx.fillStyle = '#d1dad4';
    dCtx.beginPath();
    dCtx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    dCtx.fill();

    dCtx.fillStyle = '#92a198';
    dCtx.font = 'bold 11px monospace';
    dCtx.textAlign = 'center';
    dCtx.fillText(label, cx, cy + rad * 0.56);
  };

  // Large RPM & KM/H dial faces leave center clean for live animated 3D gauge needles
  drawDialFace(118, 96, 62, 'RPM x1000', 8, null);
  drawDialFace(256, 96, 66, 'KM/H', 10, null);
  drawDialFace(376, 58, 34, 'FUEL', 4, Math.PI * 1.9);
  drawDialFace(376, 134, 34, 'TEMP', 4, Math.PI * 1.35);

  dCtx.fillStyle = '#13211a';
  dCtx.fillRect(426, 30, 68, 132);
  dCtx.strokeStyle = '#2d473a';
  dCtx.lineWidth = 1.5;
  dCtx.strokeRect(426, 30, 68, 132);

  dCtx.font = 'bold 12px monospace';
  dCtx.textAlign = 'center';
  dCtx.fillStyle = '#A5C96B';
  dCtx.fillText('4WD', 460, 56);
  dCtx.fillStyle = '#f59e0b';
  dCtx.fillText('DIFF', 460, 84);
  dCtx.fillStyle = '#cbd5d0';
  dCtx.fillText('12.8V', 460, 114);
  dCtx.fillStyle = '#86efac';
  dCtx.fillText('OIL OK', 460, 142);

  const dashboardGaugeMap = new THREE.CanvasTexture(dashCanvas);
  dashboardGaugeMap.colorSpace = THREE.SRGBColorSpace;
  dashboardGaugeMap.anisotropy = maxAnisotropy;

  // 5. Fine radiator grille honeycomb mesh texture
  const grilleCanvas = document.createElement('canvas');
  grilleCanvas.width = 128;
  grilleCanvas.height = 128;
  const gCtx = grilleCanvas.getContext('2d')!;
  gCtx.fillStyle = '#121514';
  gCtx.fillRect(0, 0, 128, 128);
  gCtx.strokeStyle = '#363e3c';
  gCtx.lineWidth = 2;
  for (let y = 0; y < 128; y += 10) {
    for (let x = 0; x < 128; x += 12) {
      const ox = (Math.floor(y / 10) % 2) * 6;
      gCtx.strokeRect(x + ox, y, 8, 6);
    }
  }
  const grilleMeshMap = new THREE.CanvasTexture(grilleCanvas);
  grilleMeshMap.colorSpace = THREE.SRGBColorSpace;
  grilleMeshMap.wrapS = THREE.RepeatWrapping;
  grilleMeshMap.wrapT = THREE.RepeatWrapping;
  grilleMeshMap.repeat.set(4, 2);
  grilleMeshMap.anisotropy = maxAnisotropy;

  // 6. Treadplate / checkerplate texture
  const cpCanvas = document.createElement('canvas');
  cpCanvas.width = 128;
  cpCanvas.height = 128;
  const cpCtx = cpCanvas.getContext('2d')!;
  cpCtx.fillStyle = '#252a29';
  cpCtx.fillRect(0, 0, 128, 128);
  cpCtx.fillStyle = '#58615f';
  for (let y = 8; y < 128; y += 16) {
    for (let x = 8; x < 128; x += 16) {
      cpCtx.save();
      cpCtx.translate(x, y);
      cpCtx.rotate(((x + y) % 32 === 0 ? 1 : -1) * (Math.PI / 4));
      cpCtx.fillRect(-4, -1.5, 8, 3);
      cpCtx.restore();
    }
  }
  const checkerPlateMap = new THREE.CanvasTexture(cpCanvas);
  checkerPlateMap.colorSpace = THREE.SRGBColorSpace;
  checkerPlateMap.wrapS = THREE.RepeatWrapping;
  checkerPlateMap.wrapT = THREE.RepeatWrapping;
  checkerPlateMap.repeat.set(6, 1);
  checkerPlateMap.anisotropy = maxAnisotropy;

  // 7. Automotive metallic flake + clearcoat micro-orange-peel normal map (256x256 tileable)
  const flakeSize = 256;
  const flakeCanvas = document.createElement('canvas');
  flakeCanvas.width = flakeSize;
  flakeCanvas.height = flakeSize;
  const fCtx = flakeCanvas.getContext('2d')!;
  const fImg = fCtx.createImageData(flakeSize, flakeSize);
  for (let y = 0; y < flakeSize; y++) {
    for (let x = 0; x < flakeSize; x++) {
      const u = (x / flakeSize) * Math.PI * 2;
      const v = (y / flakeSize) * Math.PI * 2;
      // Subtle orange peel + fine metallic flake tilt
      const peelX = Math.cos(u * 5 + v * 3) * 0.04 + (rand() - 0.5) * 0.085;
      const peelY = Math.sin(u * 3 - v * 5) * 0.04 + (rand() - 0.5) * 0.085;
      const inv = 1 / Math.sqrt(peelX * peelX + peelY * peelY + 1);
      const p = (y * flakeSize + x) * 4;
      fImg.data[p] = Math.round((-peelX * inv * 0.5 + 0.5) * 255);
      fImg.data[p + 1] = Math.round((-peelY * inv * 0.5 + 0.5) * 255);
      fImg.data[p + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      fImg.data[p + 3] = 255;
    }
  }
  fCtx.putImageData(fImg, 0, 0);
  const paintFlakeNormalMap = new THREE.CanvasTexture(flakeCanvas);
  paintFlakeNormalMap.wrapS = THREE.RepeatWrapping;
  paintFlakeNormalMap.wrapT = THREE.RepeatWrapping;
  paintFlakeNormalMap.repeat.set(9, 9);
  paintFlakeNormalMap.anisotropy = maxAnisotropy;

  // 8. Tileable mud/dust splatter mask for dynamic off-road body grime
  const mudSize = 256;
  const mudCanvas = document.createElement('canvas');
  mudCanvas.width = mudSize;
  mudCanvas.height = mudSize;
  const mCtx = mudCanvas.getContext('2d')!;
  mCtx.fillStyle = '#181818';
  mCtx.fillRect(0, 0, mudSize, mudSize);
  for (let i = 0; i < 480; i++) {
    const mx = rand() * mudSize;
    const my = rand() * mudSize;
    const mr = 2 + rand() * 11;
    const v = Math.floor(80 + rand() * 175);
    mCtx.fillStyle = `rgba(${v},${v},${v},${0.22 + rand() * 0.48})`;
    for (const ox of [-mudSize, 0, mudSize]) {
      for (const oy of [-mudSize, 0, mudSize]) {
        if (mx + ox + mr < 0 || mx + ox - mr > mudSize || my + oy + mr < 0 || my + oy - mr > mudSize) continue;
        mCtx.beginPath();
        mCtx.ellipse(mx + ox, my + oy, mr, mr * (0.45 + rand() * 0.7), rand() * Math.PI, 0, Math.PI * 2);
        mCtx.fill();
      }
    }
  }
  const mudSplatterMask = new THREE.CanvasTexture(mudCanvas);
  mudSplatterMask.wrapS = THREE.RepeatWrapping;
  mudSplatterMask.wrapT = THREE.RepeatWrapping;
  mudSplatterMask.repeat.set(3, 3);
  mudSplatterMask.anisotropy = maxAnisotropy;

  // 9. Brushed slotted brake rotor map
  const rotorCanvas = document.createElement('canvas');
  rotorCanvas.width = 256;
  rotorCanvas.height = 256;
  const rotCtx = rotorCanvas.getContext('2d')!;
  rotCtx.fillStyle = '#4a4f52';
  rotCtx.fillRect(0, 0, 256, 256);
  for (let r = 46; r < 122; r += 3) {
    const tone = Math.floor(148 + Math.sin(r * 0.7) * 28);
    rotCtx.strokeStyle = `rgb(${tone},${tone + 2},${tone + 5})`;
    rotCtx.lineWidth = 2;
    rotCtx.beginPath();
    rotCtx.arc(128, 128, r, 0, Math.PI * 2);
    rotCtx.stroke();
  }
  rotCtx.strokeStyle = '#2d3133';
  rotCtx.lineWidth = 3.2;
  for (let s = 0; s < 8; s++) {
    const a = (s / 8) * Math.PI * 2;
    rotCtx.beginPath();
    rotCtx.moveTo(128 + Math.cos(a) * 56, 128 + Math.sin(a) * 56);
    rotCtx.lineTo(128 + Math.cos(a + 0.28) * 116, 128 + Math.sin(a + 0.28) * 116);
    rotCtx.stroke();
  }
  const brakeRotorMap = new THREE.CanvasTexture(rotorCanvas);
  brakeRotorMap.colorSpace = THREE.SRGBColorSpace;
  brakeRotorMap.anisotropy = maxAnisotropy;

  return {
    terrainDetailMap,
    terrainRoughnessMap,
    terrainNormalMap,
    waterNormalMap,
    tireTreadMap,
    tireBumpMap,
    dashboardGaugeMap,
    grilleMeshMap,
    checkerPlateMap,
    paintFlakeNormalMap,
    mudSplatterMask,
    brakeRotorMap,
    dispose: () => {
      terrainDetailMap.dispose();
      terrainRoughnessMap.dispose();
      terrainNormalMap.dispose();
      waterNormalMap.dispose();
      tireTreadMap.dispose();
      tireBumpMap.dispose();
      dashboardGaugeMap.dispose();
      grilleMeshMap.dispose();
      checkerPlateMap.dispose();
      paintFlakeNormalMap.dispose();
      mudSplatterMask.dispose();
      brakeRotorMap.dispose();
    },
  };
}
