import * as THREE from 'three';
import { FACTORY_LEVELS } from './factoryData';
import { BunkerPhysics, GROUP_DEFAULT } from './physics';
import { HumanoidRagdoll, RagdollBoneName } from './ragdoll';
import type { WeaponId } from './types';

export type EnemyState = 'patrol' | 'alert' | 'combat' | 'search' | 'dead';

export interface EnemyHitResult {
  enemyId: string;
  enemyName: string;
  zone: 'head' | 'torso' | 'legs';
  bone: RagdollBoneName;
  damage: number;
  killed: boolean;
  hitCorpse?: boolean;
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

export interface EnemyShotEvent {
  origin: THREE.Vector3;
  endPoint: THREE.Vector3;
  hitPlayer: boolean;
  damage: number;
  shooterPos: THREE.Vector3;
  weaponId?: WeaponId;
  impulse?: number;
}

interface EnemyDef {
  id: string;
  name: string;
  coatColor: number;
  vestColor: number;
  helmetColor: number;
  hasHelmet: boolean;
  waypoints: [number, number, number][];
  reactionBase: number;
  accuracy: number;
}

const G = FACTORY_LEVELS.ground;
const F3 = FACTORY_LEVELS.f3;
const T = FACTORY_LEVELS.tunnel;

const ENEMY_DEFS: EnemyDef[] = [
  {
    id: 'scav_forklift',
    name: 'Scav · Targoncák',
    coatColor: 0x4b5340,
    vestColor: 0x383226,
    helmetColor: 0x444c3d,
    hasHelmet: true,
    waypoints: [
      [-26.5, G, -9.5],
      [-32.5, G, -14.2],
      [-25.8, G, -17.0],
    ],
    reactionBase: 0.3,
    accuracy: 0.72,
  },
  {
    id: 'scav_glass',
    name: 'Scav · Üvegfolyosó',
    coatColor: 0x5c4c3d,
    vestColor: 0x2d3233,
    helmetColor: 0x232528,
    hasHelmet: false,
    waypoints: [
      [-6.5, G, -24.5],
      [4.5, G, -24.5],
      [15.8, G, -24.5],
    ],
    reactionBase: 0.28,
    accuracy: 0.76,
  },
  {
    id: 'scav_silos',
    name: 'Scav · Silók',
    coatColor: 0x3c4c57,
    vestColor: 0x4a4332,
    helmetColor: 0x3e473c,
    hasHelmet: true,
    waypoints: [
      [-3.5, G, 9.5],
      [4.8, G, 10.6],
      [-2.5, G, 18.2],
    ],
    reactionBase: 0.34,
    accuracy: 0.68,
  },
  {
    id: 'scav_office1f',
    name: 'Scav · Iroda 1F',
    coatColor: 0x524136,
    vestColor: 0x2f332c,
    helmetColor: 0x2b2d2f,
    hasHelmet: false,
    waypoints: [
      [23.0, G, -5.0],
      [23.0, G, 5.2],
      [28.5, G, 6.2],
    ],
    reactionBase: 0.27,
    accuracy: 0.74,
  },
  {
    id: 'scav_office3f',
    name: 'Raider · Safe Room',
    coatColor: 0x2f3538,
    vestColor: 0x403828,
    helmetColor: 0x2d3632,
    hasHelmet: true,
    waypoints: [
      [29.2, F3, -2.2],
      [24.2, F3, 0.2],
      [24.2, F3, 10.5],
    ],
    reactionBase: 0.24,
    accuracy: 0.82,
  },
  {
    id: 'scav_tunnel',
    name: 'Scav · Alagút',
    coatColor: 0x4f463c,
    vestColor: 0x2c2e2b,
    helmetColor: 0x3d4239,
    hasHelmet: true,
    waypoints: [
      [-12.0, T, 2.5],
      [1.8, T, 2.5],
      [12.0, T, 15.0],
    ],
    reactionBase: 0.32,
    accuracy: 0.7,
  },
];

interface ArticulatedRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  upperArmL: THREE.Group;
  forearmL: THREE.Group;
  upperArmR: THREE.Group;
  forearmR: THREE.Group;
  thighL: THREE.Group;
  shinL: THREE.Group;
  thighR: THREE.Group;
  shinR: THREE.Group;
  muzzle: THREE.Object3D;
  flashMesh: THREE.Mesh;
  hitMeshes: { mesh: THREE.Mesh; zone: 'head' | 'torso' | 'legs'; bone: RagdollBoneName }[];
}

interface EnemyUnit {
  def: EnemyDef;
  rig: ArticulatedRig;
  ragdoll: HumanoidRagdoll;
  state: EnemyState;
  hp: number;
  maxHp: number;
  pos: THREE.Vector3;
  yaw: number;
  wpIndex: number;
  waitTimer: number;
  reactionTimer: number;
  sawPlayerAt: number;
  lastKnownPos: THREE.Vector3;
  hasLastKnown: boolean;
  fireCooldown: number;
  burstLeft: number;
  flashTimer: number;
  flinchTimer: number;
  hitFlashMat: THREE.MeshStandardMaterial;
  respawnTimer: number;
  walkPhase: number;
  searchTimer: number;
}

const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpQ = new THREE.Quaternion();
const _tmpRay = new THREE.Raycaster();
const _upAxis = new THREE.Vector3(0, 1, 0);

const RESPAWN_SECONDS = 14.0;
const BASE_HP = 100;
const MAX_ENEMY_RANGE = 36;

export class FactoryAIManager {
  public readonly root = new THREE.Group();
  public readonly hitMeshes: THREE.Object3D[] = [];
  public kills = 0;

  private readonly physics: BunkerPhysics;
  private readonly enemies: EnemyUnit[] = [];
  private readonly meshToEnemy = new Map<
    THREE.Object3D,
    { unit: EnemyUnit; zone: 'head' | 'torso' | 'legs'; bone: RagdollBoneName }
  >();
  private readonly disposables: { dispose: () => void }[] = [];
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly bootMat: THREE.MeshStandardMaterial;
  private readonly gunMetalMat: THREE.MeshStandardMaterial;
  private readonly woodMat: THREE.MeshStandardMaterial;
  private readonly flashMat: THREE.MeshBasicMaterial;
  private elapsed = 0;

  constructor(physics: BunkerPhysics, isSoftwareGl: boolean) {
    this.physics = physics;
    this.skinMat = this.track(new THREE.MeshStandardMaterial({ color: 0xc8a488, roughness: 0.85 }));
    this.bootMat = this.track(new THREE.MeshStandardMaterial({ color: 0x1e1e1c, roughness: 0.9 }));
    this.gunMetalMat = this.track(new THREE.MeshStandardMaterial({ color: 0x26292b, roughness: 0.48, metalness: 0.78 }));
    this.woodMat = this.track(new THREE.MeshStandardMaterial({ color: 0x6f4a2e, roughness: 0.75 }));
    this.flashMat = this.track(new THREE.MeshBasicMaterial({ color: 0xffd275, transparent: true, opacity: 0.92 }));

    for (const def of ENEMY_DEFS) {
      const coatMat = this.track(new THREE.MeshStandardMaterial({ color: def.coatColor, roughness: 0.88 }));
      const vestMat = this.track(new THREE.MeshStandardMaterial({ color: def.vestColor, roughness: 0.84 }));
      const helmMat = this.track(new THREE.MeshStandardMaterial({ color: def.helmetColor, roughness: 0.56, metalness: 0.35 }));
      const pantsMat = this.track(new THREE.MeshStandardMaterial({ color: 0x30332d, roughness: 0.92 }));

      const rig = this.buildRig(coatMat, vestMat, helmMat, pantsMat, def.hasHelmet, isSoftwareGl);
      this.root.add(rig.root);

      const ragdoll = new HumanoidRagdoll(
        this.physics.world,
        this.physics.getRagdollMaterial(),
        this.physics.bounds,
        GROUP_DEFAULT,
        'factory',
      );

      const startWp = def.waypoints[0];
      const unit: EnemyUnit = {
        def,
        rig,
        ragdoll,
        state: 'patrol',
        hp: BASE_HP,
        maxHp: BASE_HP,
        pos: new THREE.Vector3(startWp[0], startWp[1], startWp[2]),
        yaw: 0,
        wpIndex: 1 % def.waypoints.length,
        waitTimer: 0.5 + Math.random() * 1.2,
        reactionTimer: def.reactionBase,
        sawPlayerAt: -99,
        lastKnownPos: new THREE.Vector3(),
        hasLastKnown: false,
        fireCooldown: 0.6,
        burstLeft: 0,
        flashTimer: 0,
        flinchTimer: 0,
        hitFlashMat: coatMat,
        respawnTimer: 0,
        walkPhase: Math.random() * Math.PI * 2,
        searchTimer: 0,
      };

      this.syncRigStanding(unit);
      this.enemies.push(unit);

      for (const hm of rig.hitMeshes) {
        this.hitMeshes.push(hm.mesh);
        this.meshToEnemy.set(hm.mesh, { unit, zone: hm.zone, bone: hm.bone });
      }
    }
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private buildRig(
    coatMat: THREE.MeshStandardMaterial,
    vestMat: THREE.MeshStandardMaterial,
    helmMat: THREE.MeshStandardMaterial,
    pantsMat: THREE.MeshStandardMaterial,
    hasHelmet: boolean,
    isSoftwareGl: boolean,
  ): ArticulatedRig {
    const root = new THREE.Group();
    const hitMeshes: { mesh: THREE.Mesh; zone: 'head' | 'torso' | 'legs'; bone: RagdollBoneName }[] = [];
    const cast = !isSoftwareGl;

    const addBox = (
      parent: THREE.Object3D,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
      zone?: 'head' | 'torso' | 'legs',
      bone?: RagdollBoneName,
    ) => {
      const m = new THREE.Mesh(this.track(new THREE.BoxGeometry(w, h, d)), mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = true;
      parent.add(m);
      if (zone && bone) hitMeshes.push({ mesh: m, zone, bone });
      return m;
    };

    const pelvis = new THREE.Group();
    pelvis.position.y = 0.94;
    root.add(pelvis);
    addBox(pelvis, 0.34, 0.18, 0.22, 0, 0, 0, pantsMat, 'torso', 'pelvis');

    const torso = new THREE.Group();
    torso.position.y = 0.09;
    pelvis.add(torso);
    addBox(torso, 0.38, 0.46, 0.22, 0, 0.23, 0, coatMat, 'torso', 'torso');
    // Plate carrier / tactical rig
    addBox(torso, 0.36, 0.34, 0.26, 0, 0.24, 0.01, vestMat, 'torso', 'torso');
    addBox(torso, 0.26, 0.14, 0.06, 0, 0.18, -0.15, vestMat, 'torso', 'torso');

    // Head + helmet / beanie + balaclava
    const head = new THREE.Group();
    head.position.set(0, 0.56, 0);
    torso.add(head);
    const skull = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.22, 0.24, 0.23)), this.skinMat);
    skull.castShadow = cast;
    head.add(skull);
    hitMeshes.push({ mesh: skull, zone: 'head', bone: 'head' });
    if (hasHelmet) {
      const helm = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.145, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)), helmMat);
      helm.position.y = 0.03;
      helm.castShadow = cast;
      head.add(helm);
      hitMeshes.push({ mesh: helm, zone: 'head', bone: 'head' });
    } else {
      const beanie = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.24, 0.12, 0.25)), helmMat);
      beanie.position.y = 0.09;
      head.add(beanie);
      hitMeshes.push({ mesh: beanie, zone: 'head', bone: 'head' });
    }

    // Arms
    const upperArmL = new THREE.Group();
    upperArmL.position.set(-0.24, 0.4, 0);
    torso.add(upperArmL);
    addBox(upperArmL, 0.11, 0.3, 0.11, 0, -0.14, 0, coatMat, 'torso', 'upperArmL');
    const forearmL = new THREE.Group();
    forearmL.position.set(0, -0.28, 0);
    upperArmL.add(forearmL);
    addBox(forearmL, 0.09, 0.27, 0.09, 0, -0.12, 0, coatMat, 'torso', 'forearmL');

    const upperArmR = new THREE.Group();
    upperArmR.position.set(0.24, 0.4, 0);
    torso.add(upperArmR);
    addBox(upperArmR, 0.11, 0.3, 0.11, 0, -0.14, 0, coatMat, 'torso', 'upperArmR');
    const forearmR = new THREE.Group();
    forearmR.position.set(0, -0.28, 0);
    upperArmR.add(forearmR);
    addBox(forearmR, 0.09, 0.27, 0.09, 0, -0.12, 0, coatMat, 'torso', 'forearmR');

    // Held AK-74 rifle attached to right forearm
    const rifle = new THREE.Group();
    rifle.position.set(-0.02, -0.22, -0.18);
    rifle.rotation.x = Math.PI * 0.5;
    forearmR.add(rifle);
    addBox(rifle, 0.045, 0.48, 0.06, 0, -0.16, 0, this.gunMetalMat); // receiver/barrel
    addBox(rifle, 0.04, 0.22, 0.055, 0, 0.16, 0.01, this.woodMat); // stock
    addBox(rifle, 0.036, 0.16, 0.065, 0, -0.1, 0.075, this.woodMat); // curved mag
    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, -0.44, 0);
    rifle.add(muzzle);
    const flashMesh = new THREE.Mesh(this.track(new THREE.OctahedronGeometry(0.11, 0)), this.flashMat);
    flashMesh.position.set(0, -0.48, 0);
    flashMesh.visible = false;
    rifle.add(flashMesh);

    // Legs
    const thighL = new THREE.Group();
    thighL.position.set(-0.1, -0.05, 0);
    pelvis.add(thighL);
    addBox(thighL, 0.14, 0.42, 0.14, 0, -0.21, 0, pantsMat, 'legs', 'thighL');
    const shinL = new THREE.Group();
    shinL.position.set(0, -0.42, 0);
    thighL.add(shinL);
    addBox(shinL, 0.12, 0.42, 0.13, 0, -0.21, 0, pantsMat, 'legs', 'shinL');
    addBox(shinL, 0.13, 0.1, 0.22, 0, -0.42, -0.04, this.bootMat, 'legs', 'shinL');

    const thighR = new THREE.Group();
    thighR.position.set(0.1, -0.05, 0);
    pelvis.add(thighR);
    addBox(thighR, 0.14, 0.42, 0.14, 0, -0.21, 0, pantsMat, 'legs', 'thighR');
    const shinR = new THREE.Group();
    shinR.position.set(0, -0.42, 0);
    thighR.add(shinR);
    addBox(shinR, 0.12, 0.42, 0.13, 0, -0.21, 0, pantsMat, 'legs', 'shinR');
    addBox(shinR, 0.13, 0.1, 0.22, 0, -0.42, -0.04, this.bootMat, 'legs', 'shinR');

    return {
      root,
      pelvis,
      torso,
      head,
      upperArmL,
      forearmL,
      upperArmR,
      forearmR,
      thighL,
      shinL,
      thighR,
      shinR,
      muzzle,
      flashMesh,
      hitMeshes,
    };
  }

  public getAliveCount(): number {
    let n = 0;
    for (const e of this.enemies) if (e.state !== 'dead') n++;
    return n;
  }

  public getTotalCount(): number {
    return this.enemies.length;
  }

  public getCombatTension(playerPos: THREE.Vector3): number {
    let tension = 0;
    for (const e of this.enemies) {
      if (e.state === 'dead' || e.state === 'patrol') continue;
      const dist = e.pos.distanceTo(playerPos);
      if (dist > 34) continue;
      const prox = Math.max(0.15, 1 - dist / 34);
      const weight = e.state === 'combat' ? 0.5 : e.state === 'alert' ? 0.3 : 0.2;
      tension += prox * weight;
    }
    return Math.min(1, tension);
  }

  public resetAll(): void {
    this.kills = 0;
    for (const e of this.enemies) {
      this.respawnEnemy(e, null);
    }
  }

  public deactivateRagdolls(): void {
    for (const e of this.enemies) {
      e.ragdoll.deactivate();
    }
  }

  public notifyGunshot(origin: THREE.Vector3): void {
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const dist = e.pos.distanceTo(origin);
      // Same vertical band hearing (tunnels vs upper floor dampens slightly)
      const vertDiff = Math.abs(e.pos.y - origin.y);
      if (dist < 30 && vertDiff < 6.0) {
        e.lastKnownPos.copy(origin);
        e.hasLastKnown = true;
        if (e.state === 'patrol') {
          e.state = 'alert';
          e.searchTimer = 6.5;
          e.reactionTimer = Math.max(0.22, e.def.reactionBase + 0.14);
        }
      }
    }
  }

  public tryHitEnemy(
    hitObj: THREE.Object3D,
    hitPoint: THREE.Vector3,
    rayDir: THREE.Vector3,
    baseDamage: number,
    bulletImpulse = 7.4,
  ): EnemyHitResult | null {
    const info = this.meshToEnemy.get(hitObj);
    if (!info) return null;

    const { unit, zone, bone } = info;
    if (unit.state === 'dead') {
      // Real bullet momentum transfer straight into the struck bone of the dead ragdoll!
      unit.ragdoll.applyBulletImpulse(bone, hitPoint, rayDir, bulletImpulse);
      return {
        enemyId: unit.def.id,
        enemyName: unit.def.name,
        zone,
        bone,
        damage: 0,
        killed: false,
        hitCorpse: true,
        point: hitPoint.clone(),
        normal: rayDir.clone().negate(),
      };
    }

    const mult = zone === 'head' ? 2.8 : zone === 'legs' ? 0.65 : 1.0;
    const dmg = Math.round(baseDamage * mult);
    unit.hp = Math.max(0, unit.hp - dmg);
    unit.flinchTimer = 0.16;
    unit.hitFlashMat.emissive.setHex(0x6b1812);

    const killed = unit.hp <= 0;
    if (killed) {
      unit.state = 'dead';
      unit.respawnTimer = RESPAWN_SECONDS;
      unit.rig.flashMesh.visible = false;
      this.kills += 1;
      unit.ragdoll.activate({
        feetPos: unit.pos.clone(),
        yaw: unit.yaw,
        pitch: 0,
        crouching: false,
        baseVelocity: new THREE.Vector3(0, 0, 0),
        reason: 'external',
        impulseDir: rayDir.clone().normalize(),
        impulseStrength: Math.min(1.65, Math.max(0.55, bulletImpulse / 14)),
        hitBone: bone,
        hitPoint: hitPoint.clone(),
        bulletImpulse,
      });
    } else {
      // Immediately whip around and fight back when shot!
      unit.state = 'combat';
      unit.sawPlayerAt = this.elapsed;
      unit.reactionTimer = Math.min(unit.reactionTimer, 0.16);
      unit.lastKnownPos.copy(hitPoint).addScaledVector(rayDir, -6.0);
      unit.hasLastKnown = true;
    }

    return {
      enemyId: unit.def.id,
      enemyName: unit.def.name,
      zone,
      bone,
      damage: dmg,
      killed,
      point: hitPoint.clone(),
      normal: rayDir.clone().negate(),
    };
  }

  private respawnEnemy(unit: EnemyUnit, playerPos: THREE.Vector3 | null): void {
    unit.ragdoll.deactivate();
    let bestWp = unit.def.waypoints[0];
    if (playerPos) {
      let bestDist = -1;
      for (const wp of unit.def.waypoints) {
        const d = Math.hypot(wp[0] - playerPos.x, wp[2] - playerPos.z);
        if (d > bestDist) {
          bestDist = d;
          bestWp = wp;
        }
      }
    }
    unit.pos.set(bestWp[0], bestWp[1], bestWp[2]);
    unit.hp = unit.maxHp;
    unit.state = 'patrol';
    unit.wpIndex = (unit.def.waypoints.indexOf(bestWp) + 1) % unit.def.waypoints.length;
    unit.waitTimer = 0.6;
    unit.reactionTimer = unit.def.reactionBase;
    unit.burstLeft = 0;
    unit.fireCooldown = 0.65;
    unit.flashTimer = 0;
    unit.flinchTimer = 0;
    unit.hasLastKnown = false;
    unit.hitFlashMat.emissive.setHex(0x000000);
    unit.rig.flashMesh.visible = false;
    this.resetRigLocalPose(unit.rig);
    this.syncRigStanding(unit);
  }

  private resetRigLocalPose(rig: ArticulatedRig): void {
    rig.pelvis.position.set(0, 0.94, 0);
    rig.pelvis.quaternion.identity();
    rig.torso.quaternion.identity();
    rig.head.quaternion.identity();
    rig.upperArmL.quaternion.identity();
    rig.forearmL.quaternion.identity();
    rig.upperArmR.quaternion.identity();
    rig.forearmR.quaternion.identity();
    rig.thighL.quaternion.identity();
    rig.shinL.quaternion.identity();
    rig.thighR.quaternion.identity();
    rig.shinR.quaternion.identity();
  }

  private syncRigStanding(unit: EnemyUnit): void {
    unit.rig.root.position.copy(unit.pos);
    unit.rig.root.rotation.set(0, unit.yaw, 0);
    unit.rig.pelvis.position.set(0, 0.94, 0);
    unit.rig.pelvis.rotation.set(0, 0, 0);
  }

  private hasLineOfSight(eyePos: THREE.Vector3, targetPos: THREE.Vector3, walls: THREE.Object3D[]): boolean {
    _tmpDir.subVectors(targetPos, eyePos);
    const dist = _tmpDir.length();
    if (dist < 0.25) return true;
    _tmpDir.divideScalar(dist);
    _tmpRay.set(eyePos, _tmpDir);
    _tmpRay.far = dist - 0.12;
    const hit = _tmpRay.intersectObjects(walls, false)[0];
    return !hit;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerAlive: boolean,
    daylightFactor: number,
    shootableWalls: THREE.Object3D[],
    onEnemyShot: (ev: EnemyShotEvent) => void,
  ): void {
    this.elapsed += dt;
    // Daylight boosts enemy vision (20m night -> 34m bright day)
    const sightRange = 20 + THREE.MathUtils.clamp(daylightFactor, 0, 1) * 14;
    const fovCos = Math.cos(THREE.MathUtils.degToRad(62));

    for (const unit of this.enemies) {
      if (unit.flinchTimer > 0) {
        unit.flinchTimer = Math.max(0, unit.flinchTimer - dt);
        if (unit.flinchTimer === 0) unit.hitFlashMat.emissive.setHex(0x000000);
      }

      if (unit.state === 'dead') {
        unit.respawnTimer -= dt;
        unit.ragdoll.update(dt, (x, z, y) => this.physics.getSupportHeight(x, z, y + 0.35, 0.25, 0.2));
        // Sync articulated NPC limbs straight from live cannon-es ragdoll bones
        const { pelvis } = unit.ragdoll.bones;
        unit.rig.root.position.set(0, 0, 0);
        unit.rig.root.rotation.set(0, 0, 0);
        unit.rig.pelvis.position.set(pelvis.body.position.x, pelvis.body.position.y, pelvis.body.position.z);
        unit.rig.pelvis.quaternion.set(
          pelvis.body.quaternion.x,
          pelvis.body.quaternion.y,
          pelvis.body.quaternion.z,
          pelvis.body.quaternion.w,
        );
        unit.ragdoll.computeLocalQuat('pelvis', 'torso', _tmpQ);
        unit.rig.torso.quaternion.copy(_tmpQ);
        unit.ragdoll.computeLocalQuat('torso', 'head', _tmpQ);
        unit.rig.head.quaternion.copy(_tmpQ);
        unit.ragdoll.computeLocalQuat('torso', 'upperArmL', _tmpQ);
        unit.rig.upperArmL.quaternion.copy(_tmpQ);
        unit.ragdoll.computeLocalQuat('upperArmL', 'forearmL', _tmpQ);
        unit.rig.forearmL.quaternion.copy(_tmpQ);
        unit.ragdoll.computeLocalQuat('torso', 'upperArmR', _tmpQ);
        unit.rig.upperArmR.quaternion.copy(_tmpQ);
        unit.ragdoll.computeLocalQuat('upperArmR', 'forearmR', _tmpQ);
        unit.rig.forearmR.quaternion.copy(_tmpQ);
        unit.ragdoll.computeLocalQuat('pelvis', 'thighL', _tmpQ);
        unit.rig.thighL.quaternion.copy(_tmpQ);
        unit.ragdoll.computeLocalQuat('thighL', 'shinL', _tmpQ);
        unit.rig.shinL.quaternion.copy(_tmpQ);
        unit.ragdoll.computeLocalQuat('pelvis', 'thighR', _tmpQ);
        unit.rig.thighR.quaternion.copy(_tmpQ);
        unit.ragdoll.computeLocalQuat('thighR', 'shinR', _tmpQ);
        unit.rig.shinR.quaternion.copy(_tmpQ);

        if (unit.respawnTimer <= 0) {
          this.respawnEnemy(unit, playerPos);
        }
        continue;
      }

      if (unit.flashTimer > 0) {
        unit.flashTimer -= dt;
        if (unit.flashTimer <= 0) unit.rig.flashMesh.visible = false;
      }
      if (unit.fireCooldown > 0) unit.fireCooldown -= dt;

      // Vision probe
      _tmpV1.set(unit.pos.x, unit.pos.y + 1.56, unit.pos.z);
      _tmpV2.set(playerPos.x, playerPos.y - 0.12, playerPos.z);
      const distToPlayer = _tmpV1.distanceTo(_tmpV2);

      let canSee = false;
      if (playerAlive && distToPlayer <= sightRange && Math.abs(playerPos.y - (unit.pos.y + 1.4)) < 8.5) {
        const toPlayerX = (playerPos.x - unit.pos.x) / Math.max(0.01, distToPlayer);
        const toPlayerZ = (playerPos.z - unit.pos.z) / Math.max(0.01, distToPlayer);
        const fwdX = -Math.sin(unit.yaw);
        const fwdZ = -Math.cos(unit.yaw);
        const dot = fwdX * toPlayerX + fwdZ * toPlayerZ;
        const closeSense = distToPlayer < 6.0;
        const alreadyAlert = unit.state === 'combat' || unit.state === 'alert' || unit.state === 'search';
        if (dot >= fovCos || closeSense || alreadyAlert) {
          canSee = this.hasLineOfSight(_tmpV1, _tmpV2, shootableWalls);
        }
      }

      if (canSee) {
        const recentlySeen = this.elapsed - unit.sawPlayerAt < 4.5;
        unit.sawPlayerAt = this.elapsed;
        unit.lastKnownPos.copy(playerPos);
        unit.hasLastKnown = true;
        if (unit.state !== 'combat') {
          unit.state = 'combat';
          unit.searchTimer = 5.5;
          // Realistic fast human reaction time (even faster at close quarters!)
          const closeBonus = distToPlayer < 8.0 ? 0.68 : 1.0;
          unit.reactionTimer = recentlySeen ? 0.16 : Math.max(0.19, unit.def.reactionBase * closeBonus);
        }
      } else if (unit.state === 'combat') {
        unit.state = 'search';
        unit.searchTimer = 5.0;
      }

      let movingSpeed = 0;
      const turnRate = unit.state === 'combat' || unit.state === 'alert' ? 9.5 : 4.2;

      if (unit.state === 'patrol') {
        const wp = unit.def.waypoints[unit.wpIndex];
        const dx = wp[0] - unit.pos.x;
        const dz = wp[2] - unit.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.65) {
          unit.waitTimer -= dt;
          if (unit.waitTimer <= 0) {
            unit.wpIndex = (unit.wpIndex + 1) % unit.def.waypoints.length;
            unit.waitTimer = 0.9 + Math.random() * 1.8;
          }
        } else {
          const targetYaw = Math.atan2(-dx, -dz);
          unit.yaw = this.lerpAngle(unit.yaw, targetYaw, dt * turnRate);
          const step = Math.min(d, 1.85 * dt);
          unit.pos.x += (dx / d) * step;
          unit.pos.z += (dz / d) * step;
          movingSpeed = 1.85;
        }
      } else if (unit.state === 'alert' || unit.state === 'search') {
        unit.searchTimer -= dt;
        if (unit.hasLastKnown) {
          const dx = unit.lastKnownPos.x - unit.pos.x;
          const dz = unit.lastKnownPos.z - unit.pos.z;
          const targetYaw = Math.atan2(-dx, -dz);
          unit.yaw = this.lerpAngle(unit.yaw, targetYaw, dt * 7.5);
        }
        if (unit.searchTimer <= 0) {
          unit.state = 'patrol';
          unit.hasLastKnown = false;
        }
      } else if (unit.state === 'combat') {
        const dx = playerPos.x - unit.pos.x;
        const dz = playerPos.z - unit.pos.z;
        const targetYaw = Math.atan2(-dx, -dz);
        unit.yaw = this.lerpAngle(unit.yaw, targetYaw, dt * turnRate);

        if (unit.reactionTimer > 0) {
          unit.reactionTimer = Math.max(0, unit.reactionTimer - dt);
        } else if (unit.fireCooldown <= 0 && distToPlayer <= MAX_ENEMY_RANGE) {
          if (unit.burstLeft <= 0) {
            unit.burstLeft = 2 + Math.floor(Math.random() * 2);
          }
          // Fire real aimed raycast bullet
          unit.rig.root.updateMatrixWorld(true);
          const muzzlePos = new THREE.Vector3();
          unit.rig.muzzle.getWorldPosition(muzzlePos);

          const distScale = Math.min(1, distToPlayer / 26);
          const spread = (1.0 - unit.def.accuracy) * 0.14 + distScale * 0.065;
          const aimTarget = new THREE.Vector3(
            playerPos.x + (Math.random() - 0.5) * 2 * spread * distToPlayer,
            playerPos.y - 0.25 + (Math.random() - 0.5) * 2 * spread * distToPlayer * 0.75,
            playerPos.z + (Math.random() - 0.5) * 2 * spread * distToPlayer,
          );
          const shotDir = aimTarget.sub(muzzlePos).normalize();
          _tmpRay.set(muzzlePos, shotDir);
          _tmpRay.far = MAX_ENEMY_RANGE;
          const wallHit = _tmpRay.intersectObjects(shootableWalls, false)[0];

          const playerSphereDist = this.rayHitPlayerCapsule(muzzlePos, shotDir, playerPos, 0.36);
          const hitPlayer =
            playerAlive && playerSphereDist !== null && (!wallHit || playerSphereDist < wallHit.distance);

          const endPoint = hitPlayer
            ? muzzlePos.clone().addScaledVector(shotDir, playerSphereDist!)
            : wallHit
              ? wallHit.point.clone()
              : muzzlePos.clone().addScaledVector(shotDir, 30);

          unit.rig.flashMesh.visible = true;
          unit.flashTimer = 0.055;
          unit.burstLeft -= 1;
          unit.fireCooldown = unit.burstLeft > 0 ? 0.13 + Math.random() * 0.06 : 0.85 + Math.random() * 0.55;

          const dmg = hitPlayer ? Math.round(12 + Math.random() * 7) : 0;
          onEnemyShot({
            origin: muzzlePos,
            endPoint,
            hitPlayer,
            damage: dmg,
            shooterPos: unit.pos.clone(),
          });
        }
      }

      // Snap standing foot Y smoothly to actual floor/stair slab
      const floorY = this.physics.getSupportHeight(unit.pos.x, unit.pos.z, unit.pos.y + 0.65, 0.28, 0.55);
      unit.pos.y = THREE.MathUtils.lerp(unit.pos.y, floorY, Math.min(1, dt * 14));

      // Animate walk vs tactical shoulder aim
      this.syncRigStanding(unit);
      if (movingSpeed > 0.2) {
        unit.walkPhase += dt * 7.8;
        const swing = Math.sin(unit.walkPhase) * 0.44;
        unit.rig.thighL.rotation.x = swing;
        unit.rig.thighR.rotation.x = -swing;
        unit.rig.shinL.rotation.x = Math.max(0, -swing * 0.7);
        unit.rig.shinR.rotation.x = Math.max(0, swing * 0.7);
        unit.rig.upperArmR.rotation.x = 0.45;
        unit.rig.forearmR.rotation.x = 0.45;
        unit.rig.upperArmL.rotation.x = 0.35;
      } else {
        unit.rig.thighL.rotation.x *= 0.85;
        unit.rig.thighR.rotation.x *= 0.85;
        unit.rig.shinL.rotation.x *= 0.85;
        unit.rig.shinR.rotation.x *= 0.85;
        if (unit.state === 'combat' || unit.state === 'alert') {
          // Raised rifle ADS combat stance
          unit.rig.upperArmR.rotation.x = THREE.MathUtils.lerp(unit.rig.upperArmR.rotation.x, 1.38, dt * 10);
          unit.rig.forearmR.rotation.x = THREE.MathUtils.lerp(unit.rig.forearmR.rotation.x, 0.08, dt * 10);
          unit.rig.upperArmL.rotation.x = THREE.MathUtils.lerp(unit.rig.upperArmL.rotation.x, 1.05, dt * 10);
          unit.rig.upperArmL.rotation.z = THREE.MathUtils.lerp(unit.rig.upperArmL.rotation.z, 0.38, dt * 10);
        } else {
          unit.rig.upperArmR.rotation.x = THREE.MathUtils.lerp(unit.rig.upperArmR.rotation.x, 0.42, dt * 6);
          unit.rig.forearmR.rotation.x = THREE.MathUtils.lerp(unit.rig.forearmR.rotation.x, 0.38, dt * 6);
          unit.rig.upperArmL.rotation.x = THREE.MathUtils.lerp(unit.rig.upperArmL.rotation.x, 0.2, dt * 6);
          unit.rig.upperArmL.rotation.z = THREE.MathUtils.lerp(unit.rig.upperArmL.rotation.z, 0, dt * 6);
        }
      }
      if (unit.flinchTimer > 0) {
        unit.rig.torso.rotation.x = -0.18;
      } else {
        unit.rig.torso.rotation.x = THREE.MathUtils.lerp(unit.rig.torso.rotation.x, 0, dt * 12);
      }
    }
  }

  private rayHitPlayerCapsule(origin: THREE.Vector3, dir: THREE.Vector3, playerEye: THREE.Vector3, radius: number): number | null {
    // Test ray against vertical cylinder centered at player body
    const center = _tmpV1.set(playerEye.x, playerEye.y - 0.72, playerEye.z);
    const ocX = center.x - origin.x;
    const ocY = center.y - origin.y;
    const ocZ = center.z - origin.z;
    const t = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
    if (t < 0) return null;
    const px = origin.x + dir.x * t;
    const py = origin.y + dir.y * t;
    const pz = origin.z + dir.z * t;
    if (py < playerEye.y - 1.66 || py > playerEye.y + 0.14) return null;
    const dx = px - playerEye.x;
    const dz = pz - playerEye.z;
    if (dx * dx + dz * dz <= radius * radius) return t;
    return null;
  }

  private lerpAngle(cur: number, target: number, alpha: number): number {
    let diff = ((target - cur + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return cur + diff * Math.min(1, alpha);
  }

  public dispose(): void {
    for (const e of this.enemies) {
      e.ragdoll.dispose();
    }
    for (const d of this.disposables) {
      d.dispose();
    }
    // Keep unused ref happy
    void _upAxis;
  }
}
