import * as THREE from 'three';
import type { Square } from 'https://esm.sh/chess.js@1.1.0';
import { BOARD_HALF_SPAN, BOARD_TILE_SIZE } from '../types/game';
import { coordsToSquare, squareToWorld } from '../game/chessLogic';
import {
  createFlagstoneTextures,
  createMagicRingTexture,
  createMarbleTextures,
} from './proceduralTextures';

export interface TorchBrazier {
  light: THREE.PointLight;
  flameCore: THREE.Mesh;
  flameOuter: THREE.Mesh;
  emberPoints: THREE.Points;
  emberVelocities: Float32Array;
  baseIntensity: number;
  phase: number;
}

export interface BoardEnvironment {
  boardGroup: THREE.Group;
  squareHitBoxes: THREE.Mesh[];
  setSelectionSquare: (square: Square | null) => void;
  setMoveIndicators: (moves: Array<{ square: Square; isCapture: boolean }>) => void;
  setCheckSquare: (square: Square | null) => void;
  update: (elapsed: number, delta: number) => void;
  dispose: () => void;
}

export function createBoardEnvironment(
  scene: THREE.Scene,
  maxAnisotropy: number
): BoardEnvironment {
  const boardGroup = new THREE.Group();
  scene.add(boardGroup);

  const disposables: Array<{ dispose: () => void }> = [];

  // Procedural textures
  const lightMarble = createMarbleTextures('light', maxAnisotropy);
  const darkMarble = createMarbleTextures('dark', maxAnisotropy);
  const flagstone = createFlagstoneTextures(maxAnisotropy);
  const moveRingTex = createMagicRingTexture('#e2b857');
  const captureRingTex = createMagicRingTexture('#ef4444');
  const selectRingTex = createMagicRingTexture('#f5d076');
  disposables.push(
    lightMarble.map,
    lightMarble.bumpMap,
    darkMarble.map,
    darkMarble.bumpMap,
    flagstone.map,
    flagstone.bumpMap,
    moveRingTex,
    captureRingTex,
    selectRingTex
  );

  // Surrounding dungeon flagstone floor (sits below board plinth at y = -0.58)
  const floorGeo = new THREE.PlaneGeometry(96, 96);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x2a2d36,
    map: flagstone.map,
    bumpMap: flagstone.bumpMap,
    bumpScale: 0.06,
    roughness: 0.86,
    metalness: 0.08,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.58;
  floor.receiveShadow = true;
  scene.add(floor);
  disposables.push(floorGeo, floorMat);

  // Heavy carved stone board plinth & stepped border frame
  const plinthGeo = new THREE.BoxGeometry(18.6, 0.56, 18.6);
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x20222a,
    bumpMap: flagstone.bumpMap,
    bumpScale: 0.04,
    roughness: 0.72,
    metalness: 0.15,
  });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = -0.3;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  boardGroup.add(plinth);
  disposables.push(plinthGeo, plinthMat);

  // Metallic inlay trim border around the 8x8 tiles
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x8e7442,
    roughness: 0.34,
    metalness: 0.85,
  });
  const borderWidth = BOARD_HALF_SPAN * 2 + 0.32;
  const trimThickness = 0.14;
  const trimGeoH = new THREE.BoxGeometry(borderWidth + trimThickness, 0.09, trimThickness);
  const trimGeoV = new THREE.BoxGeometry(trimThickness, 0.09, borderWidth);

  const trimN = new THREE.Mesh(trimGeoH, trimMat);
  trimN.position.set(0, -0.01, -BOARD_HALF_SPAN - 0.16);
  const trimS = new THREE.Mesh(trimGeoH, trimMat);
  trimS.position.set(0, -0.01, BOARD_HALF_SPAN + 0.16);
  const trimW = new THREE.Mesh(trimGeoV, trimMat);
  trimW.position.set(-BOARD_HALF_SPAN - 0.16, -0.01, 0);
  const trimE = new THREE.Mesh(trimGeoV, trimMat);
  trimE.position.set(BOARD_HALF_SPAN + 0.16, -0.01, 0);
  boardGroup.add(trimN, trimS, trimW, trimE);
  disposables.push(trimGeoH, trimGeoV, trimMat);

  // 64 weathered marble tiles (offset slightly in height/gap for authentic stone seams)
  const tileGeo = new THREE.BoxGeometry(BOARD_TILE_SIZE - 0.03, 0.12, BOARD_TILE_SIZE - 0.03);
  const lightTileMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbd3c4,
    map: lightMarble.map,
    bumpMap: lightMarble.bumpMap,
    bumpScale: 0.014,
    roughness: 0.34,
    metalness: 0.04,
    clearcoat: 0.45,
    clearcoatRoughness: 0.25,
  });
  const darkTileMat = new THREE.MeshPhysicalMaterial({
    color: 0x202430,
    map: darkMarble.map,
    bumpMap: darkMarble.bumpMap,
    bumpScale: 0.016,
    roughness: 0.28,
    metalness: 0.1,
    clearcoat: 0.55,
    clearcoatRoughness: 0.2,
  });
  disposables.push(tileGeo, lightTileMat, darkTileMat);

  // Invisible raycasting hitboxes on layer 1 (one per square)
  const hitGeo = new THREE.PlaneGeometry(BOARD_TILE_SIZE, BOARD_TILE_SIZE);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const squareHitBoxes: THREE.Mesh[] = [];
  disposables.push(hitGeo, hitMat);

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = coordsToSquare(f, r);
      const { x, z } = squareToWorld(sq);
      const isLight = (r + f) % 2 === 1;

      const tile = new THREE.Mesh(tileGeo, isLight ? lightTileMat : darkTileMat);
      tile.position.set(x, -0.06, z);
      tile.receiveShadow = true;
      boardGroup.add(tile);

      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.rotation.x = -Math.PI / 2;
      hit.position.set(x, 0.01, z);
      hit.layers.set(1);
      hit.userData.square = sq;
      boardGroup.add(hit);
      squareHitBoxes.push(hit);
    }
  }

  // Selection vertical rim glow + floor rune
  const selectGroup = new THREE.Group();
  selectGroup.visible = false;
  boardGroup.add(selectGroup);

  const selectBeamGeo = new THREE.CylinderGeometry(0.72, 0.78, 1.35, 28, 1, true);
  const selectBeamMat = new THREE.MeshBasicMaterial({
    color: 0xf4cc6a,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const selectBeam = new THREE.Mesh(selectBeamGeo, selectBeamMat);
  selectBeam.position.y = 0.68;
  selectGroup.add(selectBeam);

  const selectRingGeo = new THREE.PlaneGeometry(BOARD_TILE_SIZE * 0.94, BOARD_TILE_SIZE * 0.94);
  const selectRingMat = new THREE.MeshBasicMaterial({
    map: selectRingTex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const selectRing = new THREE.Mesh(selectRingGeo, selectRingMat);
  selectRing.rotation.x = -Math.PI / 2;
  selectRing.position.y = 0.02;
  selectGroup.add(selectRing);
  disposables.push(selectBeamGeo, selectBeamMat, selectRingGeo, selectRingMat);

  // Check warning ring under threatened King
  const checkRingGeo = new THREE.PlaneGeometry(BOARD_TILE_SIZE * 0.96, BOARD_TILE_SIZE * 0.96);
  const checkRingMat = new THREE.MeshBasicMaterial({
    map: captureRingTex,
    color: 0xff3b3b,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const checkRing = new THREE.Mesh(checkRingGeo, checkRingMat);
  checkRing.rotation.x = -Math.PI / 2;
  checkRing.position.y = 0.025;
  checkRing.visible = false;
  boardGroup.add(checkRing);
  disposables.push(checkRingGeo, checkRingMat);

  // Pool of valid-move indicator rings (max 28 legal moves for a queen)
  const ringPool: THREE.Mesh[] = [];
  const ringGeo = new THREE.PlaneGeometry(BOARD_TILE_SIZE * 0.86, BOARD_TILE_SIZE * 0.86);
  const moveRingMat = new THREE.MeshBasicMaterial({
    map: moveRingTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const capRingMat = new THREE.MeshBasicMaterial({
    map: captureRingTex,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposables.push(ringGeo, moveRingMat, capRingMat);

  for (let i = 0; i < 32; i++) {
    const mesh = new THREE.Mesh(ringGeo, moveRingMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.024;
    mesh.visible = false;
    boardGroup.add(mesh);
    ringPool.push(mesh);
  }

  // 4 Stone Torch Braziers flanking the corners of the board
  const braziers: TorchBrazier[] = [];
  const brazierCoords: Array<[number, number]> = [
    [-11.2, -11.2],
    [11.2, -11.2],
    [-11.2, 11.2],
    [11.2, 11.2],
  ];

  const brazierStoneGeo = new THREE.CylinderGeometry(0.65, 0.85, 2.2, 8);
  const brazierBowlGeo = new THREE.CylinderGeometry(0.92, 0.45, 0.5, 8);
  const brazierIronMat = new THREE.MeshStandardMaterial({
    color: 0x2b2927,
    roughness: 0.45,
    metalness: 0.78,
  });
  const flameCoreGeo = new THREE.ConeGeometry(0.32, 1.05, 8);
  const flameCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffd27d,
    transparent: true,
    opacity: 0.92,
  });
  const flameOuterGeo = new THREE.ConeGeometry(0.5, 1.35, 8);
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: 0xff6a1a,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const emberMat = new THREE.PointsMaterial({
    color: 0xffa94d,
    size: 0.14,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(
    brazierStoneGeo,
    brazierBowlGeo,
    brazierIronMat,
    flameCoreGeo,
    flameCoreMat,
    flameOuterGeo,
    flameOuterMat,
    emberMat
  );

  brazierCoords.forEach(([bx, bz], idx) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(bx, -0.58, bz);

    const pillar = new THREE.Mesh(brazierStoneGeo, plinthMat);
    pillar.position.y = 1.1;
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    bGroup.add(pillar);

    const bowl = new THREE.Mesh(brazierBowlGeo, brazierIronMat);
    bowl.position.y = 2.35;
    bowl.castShadow = true;
    bGroup.add(bowl);

    const flameCore = new THREE.Mesh(flameCoreGeo, flameCoreMat);
    flameCore.position.y = 2.95;
    bGroup.add(flameCore);

    const flameOuter = new THREE.Mesh(flameOuterGeo, flameOuterMat);
    flameOuter.position.y = 3.05;
    bGroup.add(flameOuter);

    const emberCount = 16;
    const positions = new Float32Array(emberCount * 3);
    const velocities = new Float32Array(emberCount);
    for (let i = 0; i < emberCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 0.6;
      positions[i * 3 + 1] = 2.6 + Math.random() * 2.2;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
      velocities[i] = 0.8 + Math.random() * 1.1;
    }
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const emberPoints = new THREE.Points(emberGeo, emberMat);
    bGroup.add(emberPoints);
    disposables.push(emberGeo);

    const light = new THREE.PointLight(0xff8c3b, 38, 30, 1.75);
    light.position.set(0, 3.6, 0);
    bGroup.add(light);

    scene.add(bGroup);

    braziers.push({
      light,
      flameCore,
      flameOuter,
      emberPoints,
      emberVelocities: velocities,
      baseIntensity: 38,
      phase: idx * 1.7,
    });
  });

  return {
    boardGroup,
    squareHitBoxes,
    setSelectionSquare: (square: Square | null) => {
      if (!square) {
        selectGroup.visible = false;
        return;
      }
      const { x, z } = squareToWorld(square);
      selectGroup.position.set(x, 0, z);
      selectGroup.visible = true;
    },
    setMoveIndicators: (moves: Array<{ square: Square; isCapture: boolean }>) => {
      ringPool.forEach((ring, i) => {
        if (i < moves.length) {
          const { square, isCapture } = moves[i];
          const { x, z } = squareToWorld(square);
          ring.position.set(x, 0.024, z);
          ring.material = isCapture ? capRingMat : moveRingMat;
          ring.visible = true;
        } else {
          ring.visible = false;
        }
      });
    },
    setCheckSquare: (square: Square | null) => {
      if (!square) {
        checkRing.visible = false;
        return;
      }
      const { x, z } = squareToWorld(square);
      checkRing.position.set(x, 0.025, z);
      checkRing.visible = true;
    },
    update: (elapsed: number, delta: number) => {
      // Rotate floor arcane rings subtly
      if (selectGroup.visible) {
        selectRing.rotation.z = elapsed * 0.65;
        selectBeamMat.opacity = 0.18 + Math.sin(elapsed * 3.5) * 0.05;
      }
      if (checkRing.visible) {
        checkRing.rotation.z = -elapsed * 1.1;
        checkRingMat.opacity = 0.68 + Math.sin(elapsed * 6.0) * 0.25;
      }
      for (const ring of ringPool) {
        if (ring.visible) {
          ring.rotation.z = elapsed * 0.55;
        }
      }

      // Flickering torchlights & rising embers
      for (const b of braziers) {
        const flicker =
          Math.sin(elapsed * 7.3 + b.phase) * 0.14 +
          Math.sin(elapsed * 15.1 + b.phase * 2.1) * 0.08 +
          Math.cos(elapsed * 23.0 + b.phase) * 0.04;
        b.light.intensity = b.baseIntensity * (1 + flicker);

        const flameScale = 1 + flicker * 0.65;
        b.flameCore.scale.set(1 - flicker * 0.2, flameScale, 1 - flicker * 0.2);
        b.flameOuter.scale.set(1 + flicker * 0.3, flameScale * 1.08, 1 + flicker * 0.3);

        const posAttr = b.emberPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < b.emberVelocities.length; i++) {
          let py = posAttr.getY(i) + b.emberVelocities[i] * delta;
          let px = posAttr.getX(i) + Math.sin(elapsed * 4 + i + b.phase) * 0.18 * delta;
          if (py > 5.0) {
            py = 2.6;
            px = (Math.random() - 0.5) * 0.5;
            posAttr.setZ(i, (Math.random() - 0.5) * 0.5);
          }
          posAttr.setXY(i, px, py);
        }
        posAttr.needsUpdate = true;
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
