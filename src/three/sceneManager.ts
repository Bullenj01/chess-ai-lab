import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Color, Move, PieceSymbol, Square } from 'https://esm.sh/chess.js@1.1.0';
import {
  type BattleSpeed,
  type GameHudSnapshot,
  type GameMode,
  type GameState,
  type PendingPromotion,
} from '../types/game';
import { ChessLogic, squareToWorld } from '../game/chessLogic';
import { chooseBestMove } from '../game/aiEngine';
import { soundEngine } from '../game/soundEngine';
import { createBoardEnvironment, type BoardEnvironment } from './boardEnvironment';
import { createChessPieceMesh, createPieceMaterialPalette, type PieceMaterialPalette } from './pieceFactory';
import { DebrisPhysicsSystem } from './debrisPhysics';
import { BattleDirector } from './battleDirector';

interface PieceEntity {
  square: Square;
  type: PieceSymbol;
  color: Color;
  mesh: THREE.Group;
}

interface ActiveSlide {
  mesh: THREE.Group;
  from: THREE.Vector3;
  to: THREE.Vector3;
  elapsed: number;
  duration: number;
  hopHeight: number;
  secondaryMesh?: THREE.Group;
  secondaryFrom?: THREE.Vector3;
  secondaryTo?: THREE.Vector3;
  onComplete: () => void;
}

const DEFAULT_CAM_POS = new THREE.Vector3(0, 15.5, 17.5);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 0, 0);

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class WizardChessSceneManager {
  private container: HTMLElement;
  private onHudChange: (snapshot: GameHudSnapshot) => void;
  private onWebGLError: (message: string | null) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private envTexture: THREE.Texture;

  private boardEnv: BoardEnvironment;
  private palette: PieceMaterialPalette;
  private debris: DebrisPhysicsSystem;
  private battleDirector: BattleDirector;

  private chessLogic: ChessLogic;
  private piecesBySquare: Map<Square, PieceEntity> = new Map();

  private gameState: GameState = 'IDLE';
  private gameMode: GameMode = '1vCPU';
  private battleSpeed: BattleSpeed = 'cinematic';
  private selectedSquare: Square | null = null;
  private legalMovesForSelected: Move[] = [];
  private pendingPromotion: PendingPromotion | null = null;
  private pendingCaptureMove: Move | null = null;
  private capturedByWhite: PieceSymbol[] = [];
  private capturedByBlack: PieceSymbol[] = [];
  private lastMove: Move | null = null;
  private moveCount = 0;
  private cpuThinking = false;

  private activeSlide: ActiveSlide | null = null;
  private resettingCamera = false;
  private cpuTimerId: number | null = null;

  private raycaster = new THREE.Raycaster();
  private pointerDownPos = new THREE.Vector2();
  private ndc = new THREE.Vector2();
  private pieceHitGeo = new THREE.CylinderGeometry(0.68, 0.68, 2.35, 8);
  private pieceHitMat = new THREE.MeshBasicMaterial({ visible: false });
  private pieceHitBoxes: THREE.Mesh[] = [];

  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    onHudChange: (snapshot: GameHudSnapshot) => void,
    onWebGLError: (message: string | null) => void
  ) {
    this.container = container;
    this.onHudChange = onHudChange;
    this.onWebGLError = onWebGLError;

    this.isSoftwareGl = detectSoftwareWebGL();
    this.raycaster.layers.set(1);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090a0f);
    this.scene.fog = new THREE.FogExp2(0x090a0f, 0.023);

    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.2, 140);
    this.camera.position.copy(DEFAULT_CAM_POS);

    // Zero-dependency procedural studio environment map for rich metal/marble speculars
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    // 3-point lighting rig (1 shadow caster + cool hemisphere fill + subtle rim)
    const hemi = new THREE.HemisphereLight(0x4a5d80, 0x161412, 0.82);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffdcb8, 1.55);
    keyLight.position.set(10, 19, 12);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x6d8cc4, 0.65);
    rimLight.position.set(-12, 11, -14);
    this.scene.add(rimLight);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 8.5;
    this.controls.maxDistance = 35;
    this.controls.minPolarAngle = 0.22;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.07;
    this.controls.target.copy(DEFAULT_CAM_TARGET);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.resettingCamera = false;
    });

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.boardEnv = createBoardEnvironment(this.scene, maxAniso);
    this.palette = createPieceMaterialPalette(maxAniso);
    this.debris = new DebrisPhysicsSystem(this.scene);
    this.battleDirector = new BattleDirector(this.scene, this.camera, this.debris);

    this.chessLogic = new ChessLogic();
    this.syncBoardMeshesFromLogic();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();
    this.startLoop();
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.onWebGLError('WebGL rendering context was interrupted. Attempting recovery...');
  };

  private handleContextRestored = (): void => {
    this.onWebGLError(null);
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    soundEngine.unlock();
    this.pointerDownPos.set(e.clientX, e.clientY);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    // Only treat as board click if pointer didn't drag to orbit
    const dist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y
    );
    if (dist > 6) return;

    // Lock board raycasting during MOVING, BATTLE, PROMOTION, GAME_OVER, or CPU turn
    if (
      this.gameState === 'MOVING' ||
      this.gameState === 'BATTLE' ||
      this.gameState === 'PROMOTION' ||
      this.gameState === 'GAME_OVER' ||
      this.cpuThinking
    ) {
      return;
    }

    if (this.gameMode === '1vCPU' && this.chessLogic.getTurn() === 'b') {
      return;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.ndc, this.camera);
    const pieceHits = this.raycaster.intersectObjects(this.pieceHitBoxes, false);
    if (pieceHits.length > 0) {
      const entity = pieceHits[0].object.userData.pieceEntity as PieceEntity | undefined;
      if (entity) {
        this.handleSquareClicked(entity.square);
        return;
      }
    }

    const hits = this.raycaster.intersectObjects(this.boardEnv.squareHitBoxes, false);
    if (hits.length === 0) {
      this.clearSelection();
      return;
    }

    const clickedSquare = hits[0].object.userData.square as Square;
    this.handleSquareClicked(clickedSquare);
  };

  private handleSquareClicked(square: Square): void {
    const turn = this.chessLogic.getTurn();
    const pieceAtSquare = this.chessLogic.getPieceAt(square);

    if (this.gameState === 'PIECE_SELECTED' && this.selectedSquare) {
      // Clicking the same square deselects
      if (square === this.selectedSquare) {
        this.clearSelection();
        return;
      }

      // Check if clicked square is a legal move destination
      const matchingMove = this.legalMovesForSelected.find((m) => m.to === square);
      if (matchingMove) {
        if (this.chessLogic.isPromotionMove(this.selectedSquare, square)) {
          this.pendingPromotion = {
            from: this.selectedSquare,
            to: square,
            color: turn,
          };
          this.setState('PROMOTION');
          this.boardEnv.setMoveIndicators([]);
          this.emitHud();
          return;
        }
        this.executeMove(this.selectedSquare, square);
        return;
      }

      // Clicking another friendly piece switches selection
      if (pieceAtSquare && pieceAtSquare.color === turn) {
        this.selectSquare(square);
        return;
      }

      this.clearSelection();
      return;
    }

    // IDLE state
    if (pieceAtSquare && pieceAtSquare.color === turn) {
      this.selectSquare(square);
    }
  }

  private selectSquare(square: Square): void {
    const moves = this.chessLogic.getLegalMovesForSquare(square);
    if (moves.length === 0) {
      this.clearSelection();
      return;
    }

    this.selectedSquare = square;
    this.legalMovesForSelected = moves;
    this.setState('PIECE_SELECTED');
    this.boardEnv.setSelectionSquare(square);
    this.boardEnv.setMoveIndicators(
      moves.map((m) => ({
        square: m.to,
        isCapture: Boolean(m.captured),
      }))
    );
    soundEngine.playPieceSelect();
    this.emitHud();
  }

  private clearSelection(): void {
    this.selectedSquare = null;
    this.legalMovesForSelected = [];
    this.boardEnv.setSelectionSquare(null);
    this.boardEnv.setMoveIndicators([]);
    if (this.gameState === 'PIECE_SELECTED') {
      this.setState('IDLE');
      this.emitHud();
    }
  }

  public confirmPromotion(piece: PieceSymbol): void {
    if (this.gameState !== 'PROMOTION' || !this.pendingPromotion) return;
    const { from, to } = this.pendingPromotion;
    this.pendingPromotion = null;
    this.executeMove(from, to, piece);
  }

  private executeMove(from: Square, to: Square, promotion?: PieceSymbol): void {
    const move = this.chessLogic.makeMove(from, to, promotion);
    if (!move) {
      this.clearSelection();
      return;
    }

    this.selectedSquare = null;
    this.legalMovesForSelected = [];
    this.boardEnv.setSelectionSquare(null);
    this.boardEnv.setMoveIndicators([]);
    this.lastMove = move;
    this.moveCount += 1;

    const attackerEntity = this.piecesBySquare.get(from);
    if (!attackerEntity) return;

    // Update map ownership immediately to match logical board
    this.piecesBySquare.delete(from);

    // Handle capture (including en passant square)
    const enPassantSq = this.chessLogic.getEnPassantCapturedSquare(move);
    const defenderSquare: Square | null = move.captured ? enPassantSq ?? to : null;
    const defenderEntity = defenderSquare ? this.piecesBySquare.get(defenderSquare) : undefined;

    if (defenderSquare && defenderEntity) {
      this.piecesBySquare.delete(defenderSquare);
    }

    this.piecesBySquare.set(to, attackerEntity);
    attackerEntity.square = to;

    const finishMoveTurn = () => {
      // Handle pawn promotion mesh swap
      if (move.promotion) {
        this.promotePieceMesh(attackerEntity, move.promotion);
      }

      if (move.captured) {
        if (move.color === 'w') this.capturedByWhite.push(move.captured);
        else this.capturedByBlack.push(move.captured);
      }

      const checkedSq = this.chessLogic.getCheckedKingSquare();
      this.boardEnv.setCheckSquare(checkedSq);
      if (checkedSq) {
        soundEngine.playCheckAlert();
      }

      const outcome = this.chessLogic.getOutcome();
      if (outcome) {
        this.setState('GAME_OVER');
        soundEngine.playGameOver();
        this.emitHud();
        return;
      }

      this.setState('IDLE');
      this.emitHud();

      if (this.gameMode === '1vCPU' && this.chessLogic.getTurn() === 'b') {
        this.scheduleCpuTurn();
      }
    };

    if (defenderEntity && move.captured) {
      // Enter BATTLE cutscene state
      this.setState('BATTLE');
      this.emitHud();

      const startWorld = squareToWorld(from);
      const defenderWorld = squareToWorld(defenderSquare!);
      const targetWorld = squareToWorld(to);
      this.pendingCaptureMove = move;

      this.battleDirector.startBattle({
        attackerMesh: attackerEntity.mesh,
        defenderMesh: defenderEntity.mesh,
        attackerType: attackerEntity.type,
        attackerColor: attackerEntity.color,
        defenderColor: defenderEntity.color,
        attackerStart: new THREE.Vector3(startWorld.x, 0, startWorld.z),
        defenderPos: new THREE.Vector3(defenderWorld.x, 0, defenderWorld.z),
        finalTargetPos: new THREE.Vector3(targetWorld.x, 0, targetWorld.z),
        camStartPos: this.camera.position.clone(),
        camStartTarget: this.controls.target.clone(),
        battleSpeed: this.battleSpeed,
        onImpactRemoveDefender: () => {
          this.removePieceHitBox(defenderEntity.mesh);
          this.scene.remove(defenderEntity.mesh);
          this.disposePieceGroup(defenderEntity.mesh);
        },
        onComplete: () => {
          this.pendingCaptureMove = null;
          finishMoveTurn();
        },
      });
    } else {
      // Non-capture slide (including castling rook)
      this.setState('MOVING');
      this.emitHud();

      const fromWorld = squareToWorld(from);
      const toWorld = squareToWorld(to);
      const duration = this.battleSpeed === 'fast' ? 0.28 : 0.46;

      let secondaryMesh: THREE.Group | undefined;
      let secondaryFrom: THREE.Vector3 | undefined;
      let secondaryTo: THREE.Vector3 | undefined;

      const castling = this.chessLogic.getCastlingRookMove(move);
      if (castling) {
        const rook = this.piecesBySquare.get(castling.from);
        if (rook) {
          this.piecesBySquare.delete(castling.from);
          this.piecesBySquare.set(castling.to, rook);
          rook.square = castling.to;
          const rFrom = squareToWorld(castling.from);
          const rTo = squareToWorld(castling.to);
          secondaryMesh = rook.mesh;
          secondaryFrom = new THREE.Vector3(rFrom.x, 0, rFrom.z);
          secondaryTo = new THREE.Vector3(rTo.x, 0, rTo.z);
        }
      }

      soundEngine.playStoneSlide(duration);
      this.activeSlide = {
        mesh: attackerEntity.mesh,
        from: new THREE.Vector3(fromWorld.x, 0, fromWorld.z),
        to: new THREE.Vector3(toWorld.x, 0, toWorld.z),
        elapsed: 0,
        duration,
        hopHeight: attackerEntity.type === 'n' ? 1.65 : 0,
        secondaryMesh,
        secondaryFrom,
        secondaryTo,
        onComplete: finishMoveTurn,
      };
    }
  }

  private promotePieceMesh(entity: PieceEntity, newType: PieceSymbol): void {
    const pos = entity.mesh.position.clone();
    this.removePieceHitBox(entity.mesh);
    this.scene.remove(entity.mesh);
    this.disposePieceGroup(entity.mesh);

    const newMesh = createChessPieceMesh(newType, entity.color, this.palette);
    newMesh.position.copy(pos);
    this.attachPieceHitBox(newMesh, entity);
    this.scene.add(newMesh);

    entity.type = newType;
    entity.mesh = newMesh;
  }

  private scheduleCpuTurn(): void {
    if (this.cpuTimerId !== null) {
      window.clearTimeout(this.cpuTimerId);
    }
    this.cpuThinking = true;
    this.emitHud();

    this.cpuTimerId = window.setTimeout(() => {
      this.cpuTimerId = null;
      if (this.disposed || this.gameMode !== '1vCPU' || this.gameState !== 'IDLE') {
        this.cpuThinking = false;
        this.emitHud();
        return;
      }

      const bestMove = chooseBestMove(this.chessLogic.getRawInstance().fen(), 3);
      this.cpuThinking = false;
      if (bestMove) {
        this.executeMove(bestMove.from, bestMove.to, bestMove.promotion);
      } else {
        this.emitHud();
      }
    }, 240);
  }

  private setState(next: GameState): void {
    this.gameState = next;
    // Disable OrbitControls during MOVING, BATTLE, and PROMOTION cutscenes
    const controlsLocked =
      next === 'MOVING' || next === 'BATTLE' || next === 'PROMOTION';
    this.controls.enabled = !controlsLocked;
  }

  public setMode(mode: GameMode): void {
    if (this.gameMode === mode) return;
    this.gameMode = mode;
    this.newGame();
  }

  public setBattleSpeed(speed: BattleSpeed): void {
    this.battleSpeed = speed;
  }

  public resetCamera(): void {
    if (this.gameState === 'BATTLE' || this.gameState === 'MOVING') return;
    this.resettingCamera = true;
  }

  public newGame(): void {
    if (this.cpuTimerId !== null) {
      window.clearTimeout(this.cpuTimerId);
      this.cpuTimerId = null;
    }
    this.cpuThinking = false;
    this.activeSlide = null;
    this.pendingPromotion = null;
    this.pendingCaptureMove = null;
    this.battleDirector.abort();
    this.debris.clearAll();

    this.chessLogic.reset();
    this.selectedSquare = null;
    this.legalMovesForSelected = [];
    this.capturedByWhite = [];
    this.capturedByBlack = [];
    this.lastMove = null;
    this.moveCount = 0;

    this.boardEnv.setSelectionSquare(null);
    this.boardEnv.setMoveIndicators([]);
    this.boardEnv.setCheckSquare(null);

    this.syncBoardMeshesFromLogic();
    this.setState('IDLE');
    this.resettingCamera = true;
    this.emitHud();
  }

  private attachPieceHitBox(group: THREE.Group, entity: PieceEntity): void {
    const hitMesh = new THREE.Mesh(this.pieceHitGeo, this.pieceHitMat);
    hitMesh.position.y = 1.18;
    hitMesh.layers.set(1);
    hitMesh.name = 'piece-hitbox';
    hitMesh.userData.pieceEntity = entity;
    group.add(hitMesh);
    this.pieceHitBoxes.push(hitMesh);
  }

  private removePieceHitBox(group: THREE.Group): void {
    const hitObj = group.getObjectByName('piece-hitbox') as THREE.Mesh | undefined;
    if (hitObj) {
      const idx = this.pieceHitBoxes.indexOf(hitObj);
      if (idx !== -1) this.pieceHitBoxes.splice(idx, 1);
    }
  }

  private syncBoardMeshesFromLogic(): void {
    for (const entity of this.piecesBySquare.values()) {
      this.scene.remove(entity.mesh);
      this.disposePieceGroup(entity.mesh);
    }
    this.piecesBySquare.clear();
    this.pieceHitBoxes = [];

    const boardPieces = this.chessLogic.getBoardPieces();
    for (const p of boardPieces) {
      const mesh = createChessPieceMesh(p.type, p.color, this.palette);
      const { x, z } = squareToWorld(p.square);
      mesh.position.set(x, 0, z);
      const entity: PieceEntity = {
        square: p.square,
        type: p.type,
        color: p.color,
        mesh,
      };
      this.attachPieceHitBox(mesh, entity);
      this.scene.add(mesh);
      this.piecesBySquare.set(p.square, entity);
    }
  }

  private disposePieceGroup(group: THREE.Group): void {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.name !== 'piece-hitbox' && mesh.geometry) {
        mesh.geometry.dispose();
      }
    });
  }

  private emitHud(): void {
    this.onHudChange({
      gameState: this.gameState,
      turn: this.chessLogic.getTurn(),
      inCheck: this.chessLogic.inCheck(),
      checkedKingSquare: this.chessLogic.getCheckedKingSquare(),
      moveCount: this.moveCount,
      capturedByWhite: [...this.capturedByWhite],
      capturedByBlack: [...this.capturedByBlack],
      lastMove: this.lastMove,
      outcome: this.chessLogic.getOutcome(),
      pendingPromotion: this.pendingPromotion,
      cpuThinking: this.cpuThinking,
    });
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const delta = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.elapsedTime;

      // Update environment torches, embers, and glowing rings
      this.boardEnv.update(elapsed, delta);

      // Update debris rigid-body kinematics
      if (this.debris.hasActiveFragments()) {
        this.debris.update(delta);
      }

      // Update non-capture piece glide
      if (this.activeSlide) {
        const slide = this.activeSlide;
        slide.elapsed += delta;
        const t = Math.min(1, slide.elapsed / slide.duration);
        const ease = 1 - Math.pow(1 - t, 3);
        slide.mesh.position.lerpVectors(slide.from, slide.to, ease);
        if (slide.hopHeight > 0) {
          slide.mesh.position.y = Math.sin(t * Math.PI) * slide.hopHeight;
        }
        if (slide.secondaryMesh && slide.secondaryFrom && slide.secondaryTo) {
          slide.secondaryMesh.position.lerpVectors(
            slide.secondaryFrom,
            slide.secondaryTo,
            ease
          );
        }
        if (t >= 1) {
          slide.mesh.position.copy(slide.to);
          if (slide.secondaryMesh && slide.secondaryTo) {
            slide.secondaryMesh.position.copy(slide.secondaryTo);
          }
          const done = slide.onComplete;
          this.activeSlide = null;
          done();
        }
      }

      // Update battle choreography
      if (this.battleDirector.isActive()) {
        this.battleDirector.update(delta, this.controls.target);
      } else if (this.resettingCamera) {
        this.camera.position.x = THREE.MathUtils.damp(
          this.camera.position.x,
          DEFAULT_CAM_POS.x,
          7.5,
          delta
        );
        this.camera.position.y = THREE.MathUtils.damp(
          this.camera.position.y,
          DEFAULT_CAM_POS.y,
          7.5,
          delta
        );
        this.camera.position.z = THREE.MathUtils.damp(
          this.camera.position.z,
          DEFAULT_CAM_POS.z,
          7.5,
          delta
        );
        this.controls.target.x = THREE.MathUtils.damp(
          this.controls.target.x,
          DEFAULT_CAM_TARGET.x,
          7.5,
          delta
        );
        this.controls.target.y = THREE.MathUtils.damp(
          this.controls.target.y,
          DEFAULT_CAM_TARGET.y,
          7.5,
          delta
        );
        this.controls.target.z = THREE.MathUtils.damp(
          this.controls.target.z,
          DEFAULT_CAM_TARGET.z,
          7.5,
          delta
        );

        if (
          this.camera.position.distanceTo(DEFAULT_CAM_POS) < 0.05 &&
          this.controls.target.distanceTo(DEFAULT_CAM_TARGET) < 0.05
        ) {
          this.camera.position.copy(DEFAULT_CAM_POS);
          this.controls.target.copy(DEFAULT_CAM_TARGET);
          this.resettingCamera = false;
        }
        this.controls.update();
      } else if (this.controls.enabled) {
        this.controls.update();
      }

      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    if (this.cpuTimerId !== null) {
      window.clearTimeout(this.cpuTimerId);
    }

    this.unbindEvents();
    this.battleDirector.abort();
    this.debris.dispose();
    this.boardEnv.dispose();
    this.palette.dispose();
    this.pieceHitGeo.dispose();
    this.pieceHitMat.dispose();
    this.envTexture.dispose();

    for (const entity of this.piecesBySquare.values()) {
      this.disposePieceGroup(entity.mesh);
    }
    this.piecesBySquare.clear();

    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
