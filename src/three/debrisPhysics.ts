import * as THREE from 'three';
import type { Color } from 'https://esm.sh/chess.js@1.1.0';

export type DebrisImpulseStyle = 'melee' | 'slam' | 'magic';

interface StoneFragment {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  angularVelocity: THREE.Vector3;
  halfHeight: number;
  age: number;
  maxAge: number;
  restitution: number;
  friction: number;
  isMagicParticle: boolean;
}

const GRAVITY = -26;
const FLOOR_Y = 0.01;

export class DebrisPhysicsSystem {
  private scene: THREE.Scene;
  private fragments: StoneFragment[] = [];
  private sharedShardGeos: THREE.BufferGeometry[];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.sharedShardGeos = [
      new THREE.TetrahedronGeometry(0.16, 0),
      new THREE.DodecahedronGeometry(0.13, 0),
      new THREE.BoxGeometry(0.22, 0.11, 0.14),
      new THREE.OctahedronGeometry(0.14, 0),
    ];
  }

  public spawnShatter(
    origin: THREE.Vector3,
    attackDir: THREE.Vector3,
    defenderColor: Color,
    style: DebrisImpulseStyle
  ): void {
    const stoneHex = defenderColor === 'w' ? 0xe5decb : 0x1e212a;
    const trimHex = defenderColor === 'w' ? 0xd4a94e : 0xbac4d0;
    const magicHex = defenderColor === 'w' ? 0xf59e0b : 0xef4444;

    const dir = attackDir.clone();
    dir.y = 0;
    if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
    dir.normalize();

    const shardCount = style === 'magic' ? 24 : 28;
    for (let i = 0; i < shardCount; i++) {
      const geo = this.sharedShardGeos[i % this.sharedShardGeos.length];
      const isTrim = i % 5 === 0;
      const mat = new THREE.MeshStandardMaterial({
        color: isTrim ? trimHex : stoneHex,
        roughness: isTrim ? 0.25 : 0.6,
        metalness: isTrim ? 0.85 : 0.1,
        transparent: true,
        opacity: 1,
      });

      const mesh = new THREE.Mesh(geo, mat);
      const scale = 0.65 + Math.random() * 0.95;
      mesh.scale.set(
        scale * (0.7 + Math.random() * 0.6),
        scale * (0.6 + Math.random() * 0.7),
        scale * (0.7 + Math.random() * 0.6)
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const spawnHeight = 0.25 + Math.random() * 1.45;
      mesh.position.set(
        origin.x + (Math.random() - 0.5) * 0.65,
        spawnHeight,
        origin.z + (Math.random() - 0.5) * 0.65
      );
      mesh.rotation.set(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2
      );
      this.scene.add(mesh);

      const velocity = new THREE.Vector3();
      if (style === 'melee') {
        // Strong directional spray along attack vector
        const spreadAngle = (Math.random() - 0.5) * 1.35;
        const sprayDir = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spreadAngle);
        const speed = 4.2 + Math.random() * 5.8;
        velocity.copy(sprayDir).multiplyScalar(speed);
        velocity.y = 2.6 + Math.random() * 4.5;
      } else if (style === 'slam') {
        // High upward fountain & radial burst
        const angle = Math.random() * Math.PI * 2;
        const radial = 2.2 + Math.random() * 4.6;
        velocity.set(
          Math.cos(angle) * radial,
          6.5 + Math.random() * 6.5,
          Math.sin(angle) * radial
        );
      } else {
        // Magic disintegration: swirling outward & upward burst
        const angle = (i / shardCount) * Math.PI * 2 + Math.random() * 0.4;
        const radial = 2.5 + Math.random() * 4.0;
        velocity.set(
          Math.cos(angle) * radial,
          3.8 + Math.random() * 5.5,
          Math.sin(angle) * radial
        );
      }

      const angularVelocity = new THREE.Vector3(
        (Math.random() - 0.5) * 16,
        (Math.random() - 0.5) * 16,
        (Math.random() - 0.5) * 16
      );

      this.fragments.push({
        mesh,
        velocity,
        angularVelocity,
        halfHeight: 0.08 * scale,
        age: 0,
        maxAge: 1.55 + Math.random() * 0.45,
        restitution: 0.36 + Math.random() * 0.2,
        friction: 0.84,
        isMagicParticle: false,
      });
    }

    // Extra glowing disintegration motes for magic attacks (or impact sparks for heavy hits)
    const sparkCount = style === 'magic' ? 22 : 10;
    for (let i = 0; i < sparkCount; i++) {
      const sparkGeo = this.sharedShardGeos[3];
      const sparkMat = new THREE.MeshBasicMaterial({
        color: style === 'magic' ? magicHex : 0xffb347,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(sparkGeo, sparkMat);
      const s = style === 'magic' ? 0.5 + Math.random() * 0.65 : 0.3 + Math.random() * 0.35;
      mesh.scale.setScalar(s);
      mesh.position.set(
        origin.x + (Math.random() - 0.5) * 0.8,
        0.4 + Math.random() * 1.8,
        origin.z + (Math.random() - 0.5) * 0.8
      );
      this.scene.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const radial = style === 'magic' ? 1.5 + Math.random() * 3.5 : 3 + Math.random() * 5;
      const velocity = new THREE.Vector3(
        Math.cos(angle) * radial,
        style === 'magic' ? 2.5 + Math.random() * 4.5 : 4 + Math.random() * 5,
        Math.sin(angle) * radial
      );

      this.fragments.push({
        mesh,
        velocity,
        angularVelocity: new THREE.Vector3(8, 10, 8),
        halfHeight: 0.04,
        age: 0,
        maxAge: style === 'magic' ? 1.2 + Math.random() * 0.5 : 0.75 + Math.random() * 0.3,
        restitution: 0.2,
        friction: 0.9,
        isMagicParticle: true,
      });
    }
  }

  public update(delta: number): void {
    for (let i = this.fragments.length - 1; i >= 0; i--) {
      const f = this.fragments[i];
      f.age += delta;

      if (f.age >= f.maxAge) {
        this.scene.remove(f.mesh);
        (f.mesh.material as THREE.Material).dispose();
        this.fragments.splice(i, 1);
        continue;
      }

      // Apply gravity (lighter for glowing arcane motes)
      const grav = f.isMagicParticle ? GRAVITY * 0.22 : GRAVITY;
      f.velocity.y += grav * delta;

      // Integrate position
      f.mesh.position.addScaledVector(f.velocity, delta);

      // Integrate rotational spin
      f.mesh.rotation.x += f.angularVelocity.x * delta;
      f.mesh.rotation.y += f.angularVelocity.y * delta;
      f.mesh.rotation.z += f.angularVelocity.z * delta;

      // Floor collision & bounce
      if (f.mesh.position.y <= FLOOR_Y + f.halfHeight) {
        f.mesh.position.y = FLOOR_Y + f.halfHeight;
        if (Math.abs(f.velocity.y) > 0.7) {
          f.velocity.y = -f.velocity.y * f.restitution;
        } else {
          f.velocity.y = 0;
        }
        f.velocity.x *= f.friction;
        f.velocity.z *= f.friction;
        f.angularVelocity.multiplyScalar(0.82);
      }

      // Clean opacity fade-out in final 35% of lifetime
      const fadeStart = f.maxAge * 0.65;
      if (f.age > fadeStart) {
        const t = (f.age - fadeStart) / (f.maxAge - fadeStart);
        const mat = f.mesh.material as THREE.Material & { opacity: number };
        mat.opacity = Math.max(0, 1 - t);
      }
    }
  }

  public hasActiveFragments(): boolean {
    return this.fragments.length > 0;
  }

  public clearAll(): void {
    for (const f of this.fragments) {
      this.scene.remove(f.mesh);
      (f.mesh.material as THREE.Material).dispose();
    }
    this.fragments = [];
  }

  public dispose(): void {
    this.clearAll();
    this.sharedShardGeos.forEach((g) => g.dispose());
  }
}
