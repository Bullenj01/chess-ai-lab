import * as THREE from 'three';
import type { Color, PieceSymbol } from 'https://esm.sh/chess.js@1.1.0';
import type { BattleSpeed } from '../types/game';
import { soundEngine } from '../game/soundEngine';
import type { DebrisImpulseStyle, DebrisPhysicsSystem } from './debrisPhysics';

type AttackKind =
  | 'knight_leap_slam'
  | 'knight_spin_charge'
  | 'knight_shock_stomp'
  | 'caster_lightning'
  | 'caster_energy_orbs'
  | 'caster_telekinesis'
  | 'heavy_shield_lunge'
  | 'heavy_battering_dash'
  | 'heavy_overhead_slam';

type CameraPreset =
  | 'behind_attacker'
  | 'over_defender_shoulder'
  | 'side_profile'
  | 'orbital_sweep';

type DefenderReaction = 'brace' | 'recoil';

interface BattleJob {
  attackerMesh: THREE.Group;
  defenderMesh: THREE.Group;
  attackerType: PieceSymbol;
  attackerColor: Color;
  defenderColor: Color;
  attackerStart: THREE.Vector3;
  defenderPos: THREE.Vector3;
  finalTargetPos: THREE.Vector3; // Usually defenderPos, or capture-to square for en passant
  attackKind: AttackKind;
  impulseStyle: DebrisImpulseStyle;
  cameraPreset: CameraPreset;
  defenderReaction: DefenderReaction;
  camStartPos: THREE.Vector3;
  camStartTarget: THREE.Vector3;
  camBattlePos: THREE.Vector3;
  camBattleTarget: THREE.Vector3;
  phase: 'approach' | 'windup' | 'strike' | 'aftermath' | 'return';
  elapsed: number;
  hitStopRemaining: number;
  shakeAmplitude: number;
  impactTriggered: boolean;
  speedMultiplier: number;
  tempEffects: THREE.Object3D[];
  tempDisposables: Array<{ dispose: () => void }>;
  onImpactRemoveDefender: () => void;
  onComplete: () => void;
}

const _tmpVec = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();

export class BattleDirector {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private debris: DebrisPhysicsSystem;
  private flashLight: THREE.PointLight;
  private activeJob: BattleJob | null = null;
  private lastCameraPreset: CameraPreset | null = null;
  private lastAttackByPiece: Partial<Record<PieceSymbol, AttackKind>> = {};

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    debris: DebrisPhysicsSystem
  ) {
    this.scene = scene;
    this.camera = camera;
    this.debris = debris;

    this.flashLight = new THREE.PointLight(0xffb86c, 0, 18, 1.8);
    this.flashLight.position.set(0, 3, 0);
    this.scene.add(this.flashLight);
  }

  public isActive(): boolean {
    return this.activeJob !== null;
  }

  private pickAttack(type: PieceSymbol): { kind: AttackKind; impulse: DebrisImpulseStyle } {
    let pool: Array<{ kind: AttackKind; impulse: DebrisImpulseStyle }>;
    if (type === 'n') {
      pool = [
        { kind: 'knight_leap_slam', impulse: 'slam' },
        { kind: 'knight_spin_charge', impulse: 'melee' },
        { kind: 'knight_shock_stomp', impulse: 'slam' },
      ];
    } else if (type === 'b' || type === 'q') {
      pool = [
        { kind: 'caster_lightning', impulse: 'magic' },
        { kind: 'caster_energy_orbs', impulse: 'magic' },
        { kind: 'caster_telekinesis', impulse: 'slam' },
      ];
    } else {
      pool = [
        { kind: 'heavy_shield_lunge', impulse: 'melee' },
        { kind: 'heavy_battering_dash', impulse: 'melee' },
        { kind: 'heavy_overhead_slam', impulse: 'slam' },
      ];
    }

    const prev = this.lastAttackByPiece[type];
    const filtered = pool.filter((item) => item.kind !== prev);
    const chosen = filtered[Math.floor(Math.random() * filtered.length)] ?? pool[0];
    this.lastAttackByPiece[type] = chosen.kind;
    return chosen;
  }

  private pickCameraPreset(): CameraPreset {
    const presets: CameraPreset[] = [
      'behind_attacker',
      'over_defender_shoulder',
      'side_profile',
      'orbital_sweep',
    ];
    const filtered = presets.filter((p) => p !== this.lastCameraPreset);
    const chosen = filtered[Math.floor(Math.random() * filtered.length)] ?? presets[0];
    this.lastCameraPreset = chosen;
    return chosen;
  }

  private computeBattleCamera(
    preset: CameraPreset,
    attackerStart: THREE.Vector3,
    defenderPos: THREE.Vector3
  ): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const forward = defenderPos.clone().sub(attackerStart);
    forward.y = 0;
    if (forward.lengthSq() < 0.01) forward.set(0, 0, -1);
    forward.normalize();

    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const mid = attackerStart.clone().lerp(defenderPos, 0.55);
    const strikeFocus = attackerStart.clone().lerp(defenderPos, 0.72);
    strikeFocus.y = 1.25;

    if (preset === 'behind_attacker') {
      const pos = strikeFocus
        .clone()
        .addScaledVector(forward, -6.2)
        .addScaledVector(right, 2.2);
      pos.y = 3.0;
      return { pos, target: defenderPos.clone().setY(1.15) };
    }

    if (preset === 'over_defender_shoulder') {
      const pos = defenderPos
        .clone()
        .addScaledVector(forward, 4.4)
        .addScaledVector(right, -2.3);
      pos.y = 3.25;
      return { pos, target: mid.clone().setY(1.2) };
    }

    if (preset === 'side_profile') {
      const sideSign = Math.random() > 0.5 ? 1 : -1;
      const pos = mid.clone().addScaledVector(right, sideSign * 6.4);
      pos.y = 2.65;
      return { pos, target: mid.clone().setY(1.15) };
    }

    // orbital_sweep starting offset
    const pos = strikeFocus
      .clone()
      .addScaledVector(forward, -4.5)
      .addScaledVector(right, -4.5);
    pos.y = 3.6;
    return { pos, target: defenderPos.clone().setY(1.1) };
  }

  public startBattle(params: {
    attackerMesh: THREE.Group;
    defenderMesh: THREE.Group;
    attackerType: PieceSymbol;
    attackerColor: Color;
    defenderColor: Color;
    attackerStart: THREE.Vector3;
    defenderPos: THREE.Vector3;
    finalTargetPos: THREE.Vector3;
    camStartPos: THREE.Vector3;
    camStartTarget: THREE.Vector3;
    battleSpeed: BattleSpeed;
    onImpactRemoveDefender: () => void;
    onComplete: () => void;
  }): void {
    this.cleanupTempEffects();

    const { kind, impulse } = this.pickAttack(params.attackerType);
    const cameraPreset = this.pickCameraPreset();
    const defenderReaction: DefenderReaction = Math.random() > 0.5 ? 'brace' : 'recoil';
    const camFrame = this.computeBattleCamera(
      cameraPreset,
      params.attackerStart,
      params.defenderPos
    );

    // Orient attacker toward defender cleanly
    const dx = params.defenderPos.x - params.attackerStart.x;
    const dz = params.defenderPos.z - params.attackerStart.z;
    const targetYaw = Math.atan2(-dx, -dz);
    params.attackerMesh.rotation.y = targetYaw;

    this.activeJob = {
      attackerMesh: params.attackerMesh,
      defenderMesh: params.defenderMesh,
      attackerType: params.attackerType,
      attackerColor: params.attackerColor,
      defenderColor: params.defenderColor,
      attackerStart: params.attackerStart.clone(),
      defenderPos: params.defenderPos.clone(),
      finalTargetPos: params.finalTargetPos.clone(),
      attackKind: kind,
      impulseStyle: impulse,
      cameraPreset,
      defenderReaction,
      camStartPos: params.camStartPos.clone(),
      camStartTarget: params.camStartTarget.clone(),
      camBattlePos: camFrame.pos,
      camBattleTarget: camFrame.target,
      phase: 'approach',
      elapsed: 0,
      hitStopRemaining: 0,
      shakeAmplitude: 0,
      impactTriggered: false,
      speedMultiplier: params.battleSpeed === 'fast' ? 1.95 : 1.0,
      tempEffects: [],
      tempDisposables: [],
      onImpactRemoveDefender: params.onImpactRemoveDefender,
      onComplete: params.onComplete,
    };

    soundEngine.playStoneSlide(0.45);
  }

  private spawnLightningEffect(job: BattleJob): void {
    const start = new THREE.Vector3(job.defenderPos.x, 9.5, job.defenderPos.z);
    const end = new THREE.Vector3(job.defenderPos.x, 0.4, job.defenderPos.z);
    const points: THREE.Vector3[] = [];
    const segments = 9;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const p = start.clone().lerp(end, t);
      if (i > 0 && i < segments) {
        p.x += (Math.random() - 0.5) * 0.9;
        p.z += (Math.random() - 0.5) * 0.9;
      }
      points.push(p);
    }

    const curve = new THREE.CatmullRomCurve3(points);
    const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.11, 8, false);
    const boltColor = job.attackerColor === 'w' ? 0xfcd34d : 0xef4444;
    const tubeMat = new THREE.MeshBasicMaterial({
      color: boltColor,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
    });
    const boltMesh = new THREE.Mesh(tubeGeo, tubeMat);
    this.scene.add(boltMesh);
    job.tempEffects.push(boltMesh);
    job.tempDisposables.push(tubeGeo, tubeMat);
  }

  private spawnEnergyOrbs(job: BattleJob, progress: number): void {
    if (job.tempEffects.length === 0) {
      const orbColor = job.attackerColor === 'w' ? 0xfbbf24 : 0xdc2626;
      const orbGeo = new THREE.SphereGeometry(0.24, 14, 12);
      const orbMat = new THREE.MeshBasicMaterial({
        color: orbColor,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      });
      job.tempDisposables.push(orbGeo, orbMat);

      for (let i = 0; i < 3; i++) {
        const orb = new THREE.Mesh(orbGeo, orbMat);
        this.scene.add(orb);
        job.tempEffects.push(orb);
      }
    }

    const baseStart = job.attackerMesh.position.clone().setY(1.9);
    const target = job.defenderPos.clone().setY(1.1);
    job.tempEffects.forEach((orb, idx) => {
      const phaseOffset = (idx * Math.PI * 2) / 3;
      const pos = baseStart.clone().lerp(target, progress);
      const arcRadius = Math.sin(progress * Math.PI) * 1.1;
      pos.x += Math.cos(progress * Math.PI * 3 + phaseOffset) * arcRadius;
      pos.y += Math.sin(progress * Math.PI) * 0.9 + Math.sin(progress * 6 + phaseOffset) * 0.25;
      pos.z += Math.sin(progress * Math.PI * 3 + phaseOffset) * arcRadius;
      orb.position.copy(pos);
      orb.scale.setScalar(0.8 + Math.sin(progress * Math.PI) * 0.6);
    });
  }

  private cleanupTempEffects(): void {
    if (!this.activeJob) return;
    for (const obj of this.activeJob.tempEffects) {
      this.scene.remove(obj);
    }
    for (const d of this.activeJob.tempDisposables) {
      d.dispose();
    }
    this.activeJob.tempEffects = [];
    this.activeJob.tempDisposables = [];
  }

  private triggerImpact(job: BattleJob): void {
    if (job.impactTriggered) return;
    job.impactTriggered = true;
    job.hitStopRemaining = 0.07; // Exact 70ms hit-stop freeze
    job.shakeAmplitude = 0.26;

    // Flash light burst
    this.flashLight.position.set(job.defenderPos.x, 2.2, job.defenderPos.z);
    this.flashLight.color.setHex(
      job.impulseStyle === 'magic'
        ? job.attackerColor === 'w'
          ? 0xfbbf24
          : 0xef4444
        : 0xffb366
    );
    this.flashLight.intensity = 72;

    const attackDir = job.defenderPos.clone().sub(job.attackerStart);
    job.onImpactRemoveDefender();
    this.debris.spawnShatter(
      job.defenderPos,
      attackDir,
      job.defenderColor,
      job.impulseStyle
    );
    soundEngine.playBattleImpact(job.impulseStyle);
  }

  public update(rawDelta: number, currentControlsTarget: THREE.Vector3): void {
    const job = this.activeJob;
    if (!job) return;

    // Decay point-light flash & camera shake even during hit-stop
    this.flashLight.intensity = THREE.MathUtils.damp(this.flashLight.intensity, 0, 14, rawDelta);
    job.shakeAmplitude = THREE.MathUtils.damp(job.shakeAmplitude, 0, 11, rawDelta);

    // 70ms Hit-Stop pause
    if (job.hitStopRemaining > 0) {
      job.hitStopRemaining -= rawDelta;
      this.applyCameraFrame(job, rawDelta, currentControlsTarget);
      return;
    }

    const dt = rawDelta * job.speedMultiplier;
    job.elapsed += dt;

    // Compute staging point near defender (or caster firing range)
    const dir = job.defenderPos.clone().sub(job.attackerStart);
    const totalDist = dir.length();
    dir.y = 0;
    if (dir.lengthSq() > 0.0001) dir.normalize();

    const isCaster = job.attackKind.startsWith('caster_');
    const standoff = isCaster ? Math.min(4.2, totalDist * 0.65) : Math.min(2.15, totalDist * 0.65);
    const stagePos = job.defenderPos.clone().addScaledVector(dir, -standoff);

    if (job.phase === 'approach') {
      const dur = 0.45;
      const t = Math.min(1, job.elapsed / dur);
      const ease = 1 - Math.pow(1 - t, 3);
      job.attackerMesh.position.lerpVectors(job.attackerStart, stagePos, ease);

      if (t >= 1) {
        job.phase = 'windup';
        job.elapsed = 0;
        soundEngine.playBattleWindUp(job.impulseStyle);
      }
    } else if (job.phase === 'windup') {
      // 0.3s+ windup with defender brace/recoil reaction
      const dur = 0.38;
      const t = Math.min(1, job.elapsed / dur);
      const wave = Math.sin(t * Math.PI);

      // Defender 0.3s reaction
      const reactT = Math.min(1, job.elapsed / 0.3);
      const reactCurve = Math.sin(reactT * Math.PI * 0.5);
      if (job.defenderReaction === 'brace') {
        job.defenderMesh.rotation.x = reactCurve * 0.16;
        job.defenderMesh.scale.y = 1 - reactCurve * 0.07;
      } else {
        job.defenderMesh.rotation.x = -reactCurve * 0.18;
        job.defenderMesh.position.z =
          job.defenderPos.z + dir.z * reactCurve * 0.18;
        job.defenderMesh.position.x =
          job.defenderPos.x + dir.x * reactCurve * 0.18;
      }

      // Attacker windup telegraph
      if (job.attackKind === 'caster_telekinesis') {
        job.attackerMesh.position.y = wave * 0.35;
        job.defenderMesh.position.y = t * 2.2;
        job.defenderMesh.rotation.y += dt * 7;
      } else if (isCaster) {
        job.attackerMesh.position.y = wave * 0.4;
        job.attackerMesh.rotation.x = -wave * 0.15;
      } else {
        job.attackerMesh.position.lerpVectors(
          stagePos,
          stagePos.clone().addScaledVector(dir, -0.55),
          wave
        );
        job.attackerMesh.rotation.x = -wave * 0.22;
      }

      if (t >= 1) {
        job.phase = 'strike';
        job.elapsed = 0;
        if (job.attackKind === 'caster_lightning') {
          this.spawnLightningEffect(job);
        }
      }
    } else if (job.phase === 'strike') {
      const dur = job.attackKind === 'knight_leap_slam' ? 0.42 : 0.32;
      const t = Math.min(1, job.elapsed / dur);

      if (job.attackKind === 'knight_leap_slam') {
        job.attackerMesh.position.lerpVectors(stagePos, job.finalTargetPos, t);
        job.attackerMesh.position.y = Math.sin(t * Math.PI) * 3.1;
        job.attackerMesh.rotation.x = Math.sin(t * Math.PI) * 0.45;
      } else if (job.attackKind === 'knight_spin_charge') {
        job.attackerMesh.position.lerpVectors(stagePos, job.finalTargetPos, t);
        job.attackerMesh.rotation.y += dt * 22;
        job.attackerMesh.position.y = Math.sin(t * Math.PI) * 0.65;
      } else if (job.attackKind === 'knight_shock_stomp') {
        job.attackerMesh.position.lerpVectors(stagePos, job.finalTargetPos, Math.pow(t, 2));
        job.attackerMesh.position.y = Math.sin(t * Math.PI) * 1.85;
      } else if (job.attackKind === 'caster_lightning') {
        // Lightning bolt flashes brightly then attacker glides onto square
        if (job.tempEffects[0]) {
          const mat = (job.tempEffects[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
          mat.opacity = 1 - t * 0.35;
        }
        job.attackerMesh.position.y = (1 - t) * 0.35;
      } else if (job.attackKind === 'caster_energy_orbs') {
        this.spawnEnergyOrbs(job, t);
      } else if (job.attackKind === 'caster_telekinesis') {
        // Slam levitated defender violently into the board
        job.defenderMesh.position.y = (1 - t * t) * 2.2;
        job.defenderMesh.rotation.z = t * 0.6;
      } else if (job.attackKind === 'heavy_overhead_slam') {
        job.attackerMesh.position.lerpVectors(stagePos, job.finalTargetPos, t);
        job.attackerMesh.position.y = Math.sin(t * Math.PI) * 1.9;
        job.attackerMesh.rotation.x = (t - 0.3) * 0.5;
      } else {
        // heavy_shield_lunge / heavy_battering_dash
        const lungeEase = t * t;
        job.attackerMesh.position.lerpVectors(stagePos, job.finalTargetPos, lungeEase);
        job.attackerMesh.rotation.x = 0.24 * Math.sin(t * Math.PI);
      }

      if (t >= 1) {
        this.cleanupTempEffects();
        this.triggerImpact(job);
        job.phase = 'aftermath';
        job.elapsed = 0;
      }
    } else if (job.phase === 'aftermath') {
      // Ensure attacker rests cleanly on target square while debris bounces
      const settleDur = 0.72;
      const t = Math.min(1, job.elapsed / settleDur);
      const settleEase = 1 - Math.pow(1 - t, 3);

      job.attackerMesh.position.lerp(job.finalTargetPos, Math.min(1, dt * 10));
      job.attackerMesh.position.y = 0;
      job.attackerMesh.rotation.x = THREE.MathUtils.damp(job.attackerMesh.rotation.x, 0, 12, dt);
      job.attackerMesh.rotation.z = THREE.MathUtils.damp(job.attackerMesh.rotation.z, 0, 12, dt);

      const desiredYaw = job.attackerColor === 'b' ? Math.PI : 0;
      // Smoothly return facing direction toward enemy side
      const angleDiff = Math.atan2(
        Math.sin(desiredYaw - job.attackerMesh.rotation.y),
        Math.cos(desiredYaw - job.attackerMesh.rotation.y)
      );
      job.attackerMesh.rotation.y += angleDiff * Math.min(1, dt * 8);

      if (settleEase >= 1) {
        job.attackerMesh.position.copy(job.finalTargetPos);
        job.attackerMesh.rotation.set(0, desiredYaw, 0);
        job.phase = 'return';
        job.elapsed = 0;
      }
    } else if (job.phase === 'return') {
      const returnDur = 0.45;
      const t = Math.min(1, job.elapsed / returnDur);
      const ease = 1 - Math.pow(1 - t, 3);

      this.camera.position.lerpVectors(job.camBattlePos, job.camStartPos, ease);
      _tmpTarget.lerpVectors(job.camBattleTarget, job.camStartTarget, ease);
      currentControlsTarget.copy(_tmpTarget);
      this.camera.lookAt(_tmpTarget);

      if (t >= 1) {
        this.camera.position.copy(job.camStartPos);
        currentControlsTarget.copy(job.camStartTarget);
        this.camera.lookAt(job.camStartTarget);
        const done = job.onComplete;
        this.activeJob = null;
        done();
      }
      return;
    }

    this.applyCameraFrame(job, rawDelta, currentControlsTarget);
  }

  private applyCameraFrame(
    job: BattleJob,
    rawDelta: number,
    currentControlsTarget: THREE.Vector3
  ): void {
    // Orbital sweep slowly orbits around the contested square during approach/windup/strike
    if (job.cameraPreset === 'orbital_sweep') {
      const offset = job.camBattlePos.clone().sub(job.camBattleTarget);
      offset.applyAxisAngle(_tmpVec.set(0, 1, 0), rawDelta * 0.45);
      job.camBattlePos.copy(job.camBattleTarget).add(offset);
    }

    const dampLambda = 8.5;
    this.camera.position.x = THREE.MathUtils.damp(
      this.camera.position.x,
      job.camBattlePos.x,
      dampLambda,
      rawDelta
    );
    this.camera.position.y = THREE.MathUtils.damp(
      this.camera.position.y,
      job.camBattlePos.y,
      dampLambda,
      rawDelta
    );
    this.camera.position.z = THREE.MathUtils.damp(
      this.camera.position.z,
      job.camBattlePos.z,
      dampLambda,
      rawDelta
    );

    currentControlsTarget.x = THREE.MathUtils.damp(
      currentControlsTarget.x,
      job.camBattleTarget.x,
      dampLambda,
      rawDelta
    );
    currentControlsTarget.y = THREE.MathUtils.damp(
      currentControlsTarget.y,
      job.camBattleTarget.y,
      dampLambda,
      rawDelta
    );
    currentControlsTarget.z = THREE.MathUtils.damp(
      currentControlsTarget.z,
      job.camBattleTarget.z,
      dampLambda,
      rawDelta
    );

    if (job.shakeAmplitude > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * job.shakeAmplitude;
      this.camera.position.y += (Math.random() - 0.5) * job.shakeAmplitude;
      this.camera.position.z += (Math.random() - 0.5) * job.shakeAmplitude;
    }

    this.camera.lookAt(currentControlsTarget);
  }

  public abort(): void {
    this.cleanupTempEffects();
    this.flashLight.intensity = 0;
    this.activeJob = null;
  }
}
