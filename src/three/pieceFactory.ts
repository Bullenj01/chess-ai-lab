import * as THREE from 'three';
import type { Color, PieceSymbol } from 'https://esm.sh/chess.js@1.1.0';
import { createContactShadowTexture, createMarbleTextures } from './proceduralTextures';

export interface PieceMaterialPalette {
  whiteStone: THREE.MeshPhysicalMaterial;
  whiteTrim: THREE.MeshStandardMaterial;
  whiteAccent: THREE.MeshStandardMaterial;
  blackStone: THREE.MeshPhysicalMaterial;
  blackTrim: THREE.MeshStandardMaterial;
  blackAccent: THREE.MeshStandardMaterial;
  shadowMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createPieceMaterialPalette(maxAnisotropy: number): PieceMaterialPalette {
  const alabasterTex = createMarbleTextures('alabaster', maxAnisotropy);
  const obsidianTex = createMarbleTextures('obsidian', maxAnisotropy);
  const contactTex = createContactShadowTexture();

  const whiteStone = new THREE.MeshPhysicalMaterial({
    color: 0xf0e9dc,
    map: alabasterTex.map,
    bumpMap: alabasterTex.bumpMap,
    bumpScale: 0.015,
    roughness: 0.44,
    metalness: 0.05,
    clearcoat: 0.32,
    clearcoatRoughness: 0.25,
  });

  const whiteTrim = new THREE.MeshStandardMaterial({
    color: 0xd6a94e,
    roughness: 0.18,
    metalness: 0.92,
  });

  const whiteAccent = new THREE.MeshStandardMaterial({
    color: 0xe3b964,
    emissive: 0x7c5312,
    emissiveIntensity: 0.45,
    roughness: 0.28,
    metalness: 0.65,
  });

  const blackStone = new THREE.MeshPhysicalMaterial({
    color: 0x1d2028,
    map: obsidianTex.map,
    bumpMap: obsidianTex.bumpMap,
    bumpScale: 0.018,
    roughness: 0.38,
    metalness: 0.12,
    clearcoat: 0.42,
    clearcoatRoughness: 0.2,
  });

  const blackTrim = new THREE.MeshStandardMaterial({
    color: 0xbac4d0,
    roughness: 0.19,
    metalness: 0.94,
  });

  const blackAccent = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0x991b1b,
    emissiveIntensity: 0.95,
    roughness: 0.3,
    metalness: 0.4,
  });

  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });

  return {
    whiteStone,
    whiteTrim,
    whiteAccent,
    blackStone,
    blackTrim,
    blackAccent,
    shadowMat,
    dispose: () => {
      alabasterTex.map.dispose();
      alabasterTex.bumpMap.dispose();
      obsidianTex.map.dispose();
      obsidianTex.bumpMap.dispose();
      contactTex.dispose();
      whiteStone.dispose();
      whiteTrim.dispose();
      whiteAccent.dispose();
      blackStone.dispose();
      blackTrim.dispose();
      blackAccent.dispose();
      shadowMat.dispose();
    },
  };
}

function addShadows(group: THREE.Group): void {
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.name !== 'contact-shadow') {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
}

function makeLathe(pts: Array<[number, number]>, segments = 28): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    pts.map(([x, y]) => new THREE.Vector2(x, y)),
    segments
  );
}

function buildPawn(stone: THREE.Material, trim: THREE.Material, accent: THREE.Material): THREE.Group {
  const g = new THREE.Group();

  const bodyGeo = makeLathe([
    [0.0, 0.0],
    [0.54, 0.0],
    [0.56, 0.12],
    [0.48, 0.22],
    [0.44, 0.34],
    [0.32, 0.55],
    [0.24, 0.98],
    [0.2, 1.28],
    [0.3, 1.36],
    [0.19, 1.44],
    [0.0, 1.44],
  ]);
  const body = new THREE.Mesh(bodyGeo, stone);
  g.add(body);

  // Metallic base collar
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.04, 12, 28), trim);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.28;
  g.add(baseRing);

  // Metallic neck collar
  const neckRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.036, 12, 24), trim);
  neckRing.rotation.x = Math.PI / 2;
  neckRing.position.y = 1.36;
  g.add(neckRing);

  // Sculpted helmet orb
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 16), stone);
  head.position.y = 1.66;
  g.add(head);

  // Accent crown band on helmet
  const visor = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.024, 10, 24), accent);
  visor.rotation.x = Math.PI / 2;
  visor.position.y = 1.68;
  g.add(visor);

  return g;
}

function buildRook(stone: THREE.Material, trim: THREE.Material, accent: THREE.Material): THREE.Group {
  const g = new THREE.Group();

  const bodyGeo = makeLathe([
    [0.0, 0.0],
    [0.62, 0.0],
    [0.64, 0.14],
    [0.54, 0.28],
    [0.46, 0.44],
    [0.4, 1.42],
    [0.52, 1.56],
    [0.54, 1.72],
    [0.42, 1.72],
    [0.42, 1.58],
    [0.0, 1.58],
  ]);
  g.add(new THREE.Mesh(bodyGeo, stone));

  // Two forged metal reinforcement bands around tower
  const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.48, 0.08, 24), trim);
  band1.position.y = 0.52;
  g.add(band1);

  const band2 = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.04, 12, 28), trim);
  band2.rotation.x = Math.PI / 2;
  band2.position.y = 1.52;
  g.add(band2);

  // Glowing core inside parapet
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 20), accent);
  core.position.y = 1.62;
  g.add(core);

  // 6 beveled crenellations
  const merlonShape = new THREE.Shape();
  merlonShape.moveTo(-0.12, 0);
  merlonShape.lineTo(0.12, 0);
  merlonShape.lineTo(0.1, 0.28);
  merlonShape.lineTo(-0.1, 0.28);
  merlonShape.closePath();

  const merlonGeo = new THREE.ExtrudeGeometry(merlonShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  merlonGeo.center();

  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI * 2) / 6;
    const merlon = new THREE.Mesh(merlonGeo, stone);
    merlon.position.set(Math.sin(angle) * 0.44, 1.84, Math.cos(angle) * 0.44);
    merlon.rotation.y = angle;
    g.add(merlon);
  }

  return g;
}

function buildKnight(stone: THREE.Material, trim: THREE.Material, accent: THREE.Material): THREE.Group {
  const g = new THREE.Group();

  const plinthGeo = makeLathe([
    [0.0, 0.0],
    [0.6, 0.0],
    [0.62, 0.14],
    [0.52, 0.28],
    [0.46, 0.46],
    [0.36, 0.64],
    [0.0, 0.64],
  ]);
  g.add(new THREE.Mesh(plinthGeo, stone));

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 12, 28), trim);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.56;
  g.add(collar);

  // Sculpted armored charger head & neck facing -Z (forward for white)
  const headShape = new THREE.Shape();
  headShape.moveTo(-0.28, 0.0);
  headShape.lineTo(0.28, 0.0);
  headShape.quadraticCurveTo(0.38, 0.48, 0.24, 1.05);
  headShape.lineTo(0.26, 1.48); // back of skull / ear base
  headShape.lineTo(0.1, 1.66); // ear tip
  headShape.lineTo(-0.04, 1.48); // brow
  headShape.lineTo(-0.46, 1.12); // bridge of snout
  headShape.lineTo(-0.42, 0.92); // muzzle tip
  headShape.lineTo(-0.18, 0.92); // jaw
  headShape.quadraticCurveTo(-0.08, 0.58, -0.28, 0.0);

  const headGeo = new THREE.ExtrudeGeometry(headShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 3,
  });
  headGeo.translate(0, 0, -0.17);
  // Rotate so -X in shape space points toward -Z (forward)
  headGeo.rotateY(-Math.PI / 2);

  const headMesh = new THREE.Mesh(headGeo, stone);
  headMesh.position.y = 0.58;
  g.add(headMesh);

  // Metallic armored mane ridge along back of neck
  const maneShape = new THREE.Shape();
  maneShape.moveTo(0.24, 0.1);
  maneShape.lineTo(0.38, 0.22);
  maneShape.lineTo(0.32, 0.65);
  maneShape.lineTo(0.38, 1.05);
  maneShape.lineTo(0.24, 1.42);
  maneShape.lineTo(0.16, 1.4);
  maneShape.lineTo(0.2, 0.1);

  const maneGeo = new THREE.ExtrudeGeometry(maneShape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  maneGeo.translate(0, 0, -0.05);
  maneGeo.rotateY(-Math.PI / 2);
  const maneMesh = new THREE.Mesh(maneGeo, trim);
  maneMesh.position.y = 0.58;
  g.add(maneMesh);

  // Glowing visor eye slits on both flanks
  const eyeGeo = new THREE.BoxGeometry(0.46, 0.055, 0.12);
  const eyes = new THREE.Mesh(eyeGeo, accent);
  eyes.position.set(0, 1.88, -0.15);
  eyes.rotation.x = 0.22;
  g.add(eyes);

  return g;
}

function buildBishop(stone: THREE.Material, trim: THREE.Material, accent: THREE.Material): THREE.Group {
  const g = new THREE.Group();

  const bodyGeo = makeLathe([
    [0.0, 0.0],
    [0.58, 0.0],
    [0.6, 0.14],
    [0.5, 0.28],
    [0.4, 0.52],
    [0.27, 1.1],
    [0.22, 1.46],
    [0.34, 1.56],
    [0.22, 1.64],
    [0.0, 1.64],
  ]);
  g.add(new THREE.Mesh(bodyGeo, stone));

  const waistRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.038, 12, 24), trim);
  waistRing.rotation.x = Math.PI / 2;
  waistRing.position.y = 0.92;
  g.add(waistRing);

  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 12, 24), trim);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.y = 1.56;
  g.add(collarRing);

  // Mitre head (tapered dome)
  const mitreGeo = makeLathe([
    [0.0, 1.64],
    [0.24, 1.64],
    [0.33, 1.88],
    [0.28, 2.15],
    [0.14, 2.38],
    [0.0, 2.48],
  ]);
  g.add(new THREE.Mesh(mitreGeo, stone));

  // Diagonal arcane sash across mitre
  const sash = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.028, 10, 24), accent);
  sash.position.y = 1.98;
  sash.rotation.set(Math.PI / 3, 0, Math.PI / 6);
  g.add(sash);

  // Finial orb
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 14), trim);
  orb.position.y = 2.58;
  g.add(orb);

  return g;
}

function buildQueen(stone: THREE.Material, trim: THREE.Material, accent: THREE.Material): THREE.Group {
  const g = new THREE.Group();

  const bodyGeo = makeLathe([
    [0.0, 0.0],
    [0.64, 0.0],
    [0.66, 0.16],
    [0.54, 0.32],
    [0.44, 0.56],
    [0.29, 1.32],
    [0.24, 1.76],
    [0.38, 1.88],
    [0.26, 1.98],
    [0.36, 2.38],
    [0.2, 2.42],
    [0.0, 2.38],
  ]);
  g.add(new THREE.Mesh(bodyGeo, stone));

  // Royal metal bands
  const baseBand = new THREE.Mesh(new THREE.TorusGeometry(0.51, 0.045, 12, 32), trim);
  baseBand.rotation.x = Math.PI / 2;
  baseBand.position.y = 0.38;
  g.add(baseBand);

  const neckBand = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.042, 12, 28), trim);
  neckBand.rotation.x = Math.PI / 2;
  neckBand.position.y = 1.88;
  g.add(neckBand);

  const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 12, 28), trim);
  crownBand.rotation.x = Math.PI / 2;
  crownBand.position.y = 2.35;
  g.add(crownBand);

  // 8 royal crown spires
  const spireGeo = new THREE.ConeGeometry(0.065, 0.28, 6);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8;
    const spire = new THREE.Mesh(spireGeo, trim);
    spire.position.set(Math.sin(a) * 0.31, 2.5, Math.cos(a) * 0.31);
    spire.rotation.z = -Math.sin(a) * 0.18;
    spire.rotation.x = Math.cos(a) * 0.18;
    g.add(spire);
  }

  // Central arcane crown jewel
  const crownDome = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 14), stone);
  crownDome.position.y = 2.46;
  g.add(crownDome);

  const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), accent);
  jewel.position.y = 2.75;
  g.add(jewel);

  return g;
}

function buildKing(stone: THREE.Material, trim: THREE.Material, accent: THREE.Material): THREE.Group {
  const g = new THREE.Group();

  const bodyGeo = makeLathe([
    [0.0, 0.0],
    [0.68, 0.0],
    [0.7, 0.18],
    [0.58, 0.36],
    [0.46, 0.62],
    [0.33, 1.46],
    [0.28, 1.92],
    [0.42, 2.06],
    [0.3, 2.16],
    [0.44, 2.58],
    [0.28, 2.66],
    [0.0, 2.7],
  ]);
  g.add(new THREE.Mesh(bodyGeo, stone));

  const baseTrim = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 12, 32), trim);
  baseTrim.rotation.x = Math.PI / 2;
  baseTrim.position.y = 0.42;
  g.add(baseTrim);

  const mantleRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 12, 28), trim);
  mantleRing.rotation.x = Math.PI / 2;
  mantleRing.position.y = 2.06;
  g.add(mantleRing);

  const crownRim = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.045, 12, 28), trim);
  crownRim.rotation.x = Math.PI / 2;
  crownRim.position.y = 2.54;
  g.add(crownRim);

  // Crown accent collar
  const runeRing = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.36, 0.1, 24), accent);
  runeRing.position.y = 2.42;
  g.add(runeRing);

  // Beveled gothic cross finial
  const crossShape = new THREE.Shape();
  const w = 0.075;
  const arm = 0.22;
  crossShape.moveTo(-w, 0);
  crossShape.lineTo(w, 0);
  crossShape.lineTo(w, 0.22);
  crossShape.lineTo(arm, 0.22);
  crossShape.lineTo(arm, 0.36);
  crossShape.lineTo(w, 0.36);
  crossShape.lineTo(w, 0.54);
  crossShape.lineTo(-w, 0.54);
  crossShape.lineTo(-w, 0.36);
  crossShape.lineTo(-arm, 0.36);
  crossShape.lineTo(-arm, 0.22);
  crossShape.lineTo(-w, 0.22);
  crossShape.closePath();

  const crossGeo = new THREE.ExtrudeGeometry(crossShape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  crossGeo.translate(0, 0, -0.05);
  const crossMesh = new THREE.Mesh(crossGeo, trim);
  crossMesh.position.y = 2.66;
  g.add(crossMesh);

  return g;
}

export function createChessPieceMesh(
  type: PieceSymbol,
  color: Color,
  palette: PieceMaterialPalette
): THREE.Group {
  const stone = color === 'w' ? palette.whiteStone : palette.blackStone;
  const trim = color === 'w' ? palette.whiteTrim : palette.blackTrim;
  const accent = color === 'w' ? palette.whiteAccent : palette.blackAccent;

  let pieceGroup: THREE.Group;
  switch (type) {
    case 'p':
      pieceGroup = buildPawn(stone, trim, accent);
      break;
    case 'r':
      pieceGroup = buildRook(stone, trim, accent);
      break;
    case 'n':
      pieceGroup = buildKnight(stone, trim, accent);
      break;
    case 'b':
      pieceGroup = buildBishop(stone, trim, accent);
      break;
    case 'q':
      pieceGroup = buildQueen(stone, trim, accent);
      break;
    case 'k':
      pieceGroup = buildKing(stone, trim, accent);
      break;
  }

  // Ground contact shadow plane directly beneath the piece
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), palette.shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.015;
  shadowPlane.name = 'contact-shadow';
  pieceGroup.add(shadowPlane);

  // Black pieces face +Z toward White
  if (color === 'b') {
    pieceGroup.rotation.y = Math.PI;
  }

  addShadows(pieceGroup);
  pieceGroup.userData.pieceType = type;
  pieceGroup.userData.pieceColor = color;
  return pieceGroup;
}
