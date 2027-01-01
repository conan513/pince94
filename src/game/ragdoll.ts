import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { GROUP_RAGDOLL } from './physics';
import { WeaponHand } from './types';

export { GROUP_RAGDOLL };

export type RagdollBoneName =
  | 'pelvis'
  | 'torso'
  | 'head'
  | 'upperArmL'
  | 'upperArmR'
  | 'forearmL'
  | 'forearmR'
  | 'thighL'
  | 'thighR'
  | 'shinL'
  | 'shinR';

export interface RagdollBone {
  name: RagdollBoneName;
  body: CANNON.Body;
  localOffset: THREE.Vector3;
  debugMesh?: THREE.LineSegments;
}

export interface RagdollActivateOptions {
  feetPos: THREE.Vector3;
  yaw: number;
  pitch: number;
  crouching: boolean;
  baseVelocity: THREE.Vector3;
  reason: 'recoil' | 'slip' | 'external';
  impulseDir: THREE.Vector3;
  impulseStrength: number;
  hand?: WeaponHand;
  slipSide?: 'left' | 'right';
  hitBone?: RagdollBoneName;
  hitPoint?: THREE.Vector3;
  bulletImpulse?: number;
}

const _qBase = new THREE.Quaternion();
const _qEuler = new THREE.Euler();
const _vOff = new THREE.Vector3();
const _vFwd = new THREE.Vector3();
const _vRight = new THREE.Vector3();
const _vTmp = new THREE.Vector3();
const _qTmp = new THREE.Quaternion();
const _qInv = new THREE.Quaternion();

/**
 * Reusable skeleton-based humanoid ragdoll rig backed by cannon-es rigid bodies
 * and ConeTwist constraints. Shared by the first-person player and future NPCs.
 */
export class HumanoidRagdoll {
  public readonly bones: Record<RagdollBoneName, RagdollBone>;
  public readonly boneList: RagdollBone[];
  public readonly constraints: CANNON.Constraint[] = [];
  public readonly debugGroup = new THREE.Group();
  public active = false;
  public activeTime = 0;

  private readonly world: CANNON.World;
  private readonly material: CANNON.Material;
  private readonly roomBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  private readonly mode: 'hideout' | 'factory';
  private debugVisible = false;

  constructor(
    world: CANNON.World,
    material: CANNON.Material,
    roomBounds: { minX: number; maxX: number; minZ: number; maxZ: number },
    collisionMask: number,
    mode: 'hideout' | 'factory' = 'hideout',
  ) {
    this.world = world;
    this.material = material;
    this.roomBounds = roomBounds;
    this.mode = mode;
    this.debugGroup.visible = false;

    const makeBoxBone = (
      name: RagdollBoneName,
      mass: number,
      w: number,
      h: number,
      d: number,
      localOffset: THREE.Vector3,
      color = 0x5bd482,
    ): RagdollBone => {
      const shape = new CANNON.Box(new CANNON.Vec3(w * 0.5, h * 0.5, d * 0.5));
      const body = new CANNON.Body({
        mass,
        material: this.material,
        linearDamping: 0.32,
        angularDamping: 0.52,
        allowSleep: false,
        collisionFilterGroup: GROUP_RAGDOLL,
        collisionFilterMask: collisionMask,
      });
      body.addShape(shape);

      const geo = new THREE.BoxGeometry(w, h, d);
      const edges = new THREE.EdgesGeometry(geo);
      geo.dispose();
      const debugMesh = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 }),
      );
      this.debugGroup.add(debugMesh);

      return { name, body, localOffset, debugMesh };
    };

    const makeSphereBone = (
      name: RagdollBoneName,
      mass: number,
      r: number,
      localOffset: THREE.Vector3,
      color = 0xe8b84d,
    ): RagdollBone => {
      const shape = new CANNON.Sphere(r);
      const body = new CANNON.Body({
        mass,
        material: this.material,
        linearDamping: 0.3,
        angularDamping: 0.48,
        allowSleep: false,
        collisionFilterGroup: GROUP_RAGDOLL,
        collisionFilterMask: collisionMask,
      });
      body.addShape(shape);

      const geo = new THREE.SphereGeometry(r, 8, 6);
      const edges = new THREE.EdgesGeometry(geo);
      geo.dispose();
      const debugMesh = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 }),
      );
      this.debugGroup.add(debugMesh);

      return { name, body, localOffset, debugMesh };
    };

    // Proportions closely match TrueBodyRig and Factory NPCs (zero overlap, exact joint coincidence)
    const shinL = makeBoxBone('shinL', 5.8, 0.13, 0.42, 0.15, new THREE.Vector3(-0.105, 0.23, 0));
    const shinR = makeBoxBone('shinR', 5.8, 0.13, 0.42, 0.15, new THREE.Vector3(0.105, 0.23, 0));
    const thighL = makeBoxBone('thighL', 9.0, 0.15, 0.42, 0.15, new THREE.Vector3(-0.105, 0.65, 0));
    const thighR = makeBoxBone('thighR', 9.0, 0.15, 0.42, 0.15, new THREE.Vector3(0.105, 0.65, 0));
    const pelvis = makeBoxBone('pelvis', 13, 0.32, 0.16, 0.21, new THREE.Vector3(0, 0.94, 0));
    const torso = makeBoxBone('torso', 27, 0.36, 0.44, 0.22, new THREE.Vector3(0, 1.24, 0));
    const head = makeSphereBone('head', 5.5, 0.125, new THREE.Vector3(0, 1.6, 0));

    const upperArmL = makeBoxBone('upperArmL', 3.2, 0.11, 0.28, 0.11, new THREE.Vector3(-0.255, 1.27, 0));
    const upperArmR = makeBoxBone('upperArmR', 3.2, 0.11, 0.28, 0.11, new THREE.Vector3(0.255, 1.27, 0));
    const forearmL = makeBoxBone('forearmL', 2.1, 0.09, 0.26, 0.09, new THREE.Vector3(-0.255, 0.99, 0));
    const forearmR = makeBoxBone('forearmR', 2.1, 0.09, 0.26, 0.09, new THREE.Vector3(0.255, 0.99, 0));

    this.bones = {
      pelvis,
      torso,
      head,
      upperArmL,
      upperArmR,
      forearmL,
      forearmR,
      thighL,
      thighR,
      shinL,
      shinR,
    };
    this.boneList = Object.values(this.bones);

    // Keep topological parent -> child joint specs so we can enforce exact pivot cohesion after extreme impacts
    const addJoint = (
      a: RagdollBone,
      pivotA: [number, number, number],
      axisA: [number, number, number],
      b: RagdollBone,
      pivotB: [number, number, number],
      axisB: [number, number, number],
      angle: number,
      twistAngle: number,
    ) => {
      const pA = new CANNON.Vec3(pivotA[0], pivotA[1], pivotA[2]);
      const pB = new CANNON.Vec3(pivotB[0], pivotB[1], pivotB[2]);
      const axA = new CANNON.Vec3(axisA[0], axisA[1], axisA[2]).unit();
      const axB = new CANNON.Vec3(axisB[0], axisB[1], axisB[2]).unit();
      const c = new CANNON.ConeTwistConstraint(a.body, b.body, {
        pivotA: pA,
        axisA: axA,
        pivotB: pB,
        axisB: axB,
        angle,
        twistAngle,
        maxForce: 1e6,
        collideConnected: false,
      });
      for (const eq of c.equations) {
        eq.setSpookParams(1e7, 2, 1 / 60);
      }
      this.constraints.push(c);
      this.jointLinks.push({
        parent: a.body,
        child: b.body,
        pivotA: new THREE.Vector3(pivotA[0], pivotA[1], pivotA[2]),
        pivotB: new THREE.Vector3(pivotB[0], pivotB[1], pivotB[2]),
      });
    };

    // IMPORTANT: In cannon-es ConeTwistConstraint, axisA and axisB MUST point in the SAME direction in the rest pose!
    // (angle = 0 means dot(axisA, axisB) = +1; opposite axes cause an instant 180-degree collapse!)
    // Lumbar spine (world pivot y = 1.02)
    addJoint(pelvis, [0, 0.08, 0], [0, 1, 0], torso, [0, -0.22, 0], [0, 1, 0], 0.42, 0.26);
    // Neck (world pivot y = 1.47)
    addJoint(torso, [0, 0.23, 0], [0, 1, 0], head, [0, -0.13, 0], [0, 1, 0], 0.52, 0.36);
    // Shoulders (world pivot [±0.255, 1.41, 0])
    addJoint(torso, [-0.255, 0.17, 0], [0, -1, 0], upperArmL, [0, 0.14, 0], [0, -1, 0], 1.18, 0.52);
    addJoint(torso, [0.255, 0.17, 0], [0, -1, 0], upperArmR, [0, 0.14, 0], [0, -1, 0], 1.18, 0.52);
    // Elbows (world pivot [±0.255, 1.125, 0])
    addJoint(upperArmL, [0, -0.145, 0], [0, -1, 0], forearmL, [0, 0.135, 0], [0, -1, 0], 0.98, 0.16);
    addJoint(upperArmR, [0, -0.145, 0], [0, -1, 0], forearmR, [0, 0.135, 0], [0, -1, 0], 0.98, 0.16);
    // Hips (world pivot [±0.105, 0.86, 0])
    addJoint(pelvis, [-0.105, -0.08, 0], [0, -1, 0], thighL, [0, 0.21, 0], [0, -1, 0], 0.82, 0.34);
    addJoint(pelvis, [0.105, -0.08, 0], [0, -1, 0], thighR, [0, 0.21, 0], [0, -1, 0], 0.82, 0.34);
    // Knees (world pivot [±0.105, 0.44, 0])
    addJoint(thighL, [0, -0.21, 0], [0, -1, 0], shinL, [0, 0.21, 0], [0, -1, 0], 1.05, 0.12);
    addJoint(thighR, [0, -0.21, 0], [0, -1, 0], shinR, [0, 0.21, 0], [0, -1, 0], 1.05, 0.12);
  }

  private readonly jointLinks: {
    parent: CANNON.Body;
    child: CANNON.Body;
    pivotA: THREE.Vector3;
    pivotB: THREE.Vector3;
  }[] = [];

  private enforceJointAnchors(): void {
    const MAX_DRIFT = 0.025;
    for (const link of this.jointLinks) {
      const pq = link.parent.quaternion;
      const cq = link.child.quaternion;
      _qTmp.set(pq.x, pq.y, pq.z, pq.w);
      _vOff.copy(link.pivotA).applyQuaternion(_qTmp);
      const ax = link.parent.position.x + _vOff.x;
      const ay = link.parent.position.y + _vOff.y;
      const az = link.parent.position.z + _vOff.z;

      _qInv.set(cq.x, cq.y, cq.z, cq.w);
      _vOff.copy(link.pivotB).applyQuaternion(_qInv);
      const bx = link.child.position.x + _vOff.x;
      const by = link.child.position.y + _vOff.y;
      const bz = link.child.position.z + _vOff.z;

      const dx = ax - bx;
      const dy = ay - by;
      const dz = az - bz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > MAX_DRIFT) {
        const pull = (dist - MAX_DRIFT) / dist;
        link.child.position.x += dx * pull;
        link.child.position.y += dy * pull;
        link.child.position.z += dz * pull;
        // Gently match velocity along the pulled axis so the joint stops fighting itself
        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;
        const relV =
          (link.child.velocity.x - link.parent.velocity.x) * nx +
          (link.child.velocity.y - link.parent.velocity.y) * ny +
          (link.child.velocity.z - link.parent.velocity.z) * nz;
        if (relV < 0) {
          const damp = relV * 0.65;
          link.child.velocity.x -= nx * damp;
          link.child.velocity.y -= ny * damp;
          link.child.velocity.z -= nz * damp;
        }
      }
    }
  }

  public setDebugVisible(visible: boolean): void {
    this.debugVisible = visible;
    this.debugGroup.visible = visible && this.active;
  }

  public activate(opts: RagdollActivateOptions): void {
    this.deactivate();
    this.active = true;
    this.activeTime = 0;

    _qBase.setFromAxisAngle(_vTmp.set(0, 1, 0), opts.yaw);
    _vFwd.set(-Math.sin(opts.yaw), 0, -Math.cos(opts.yaw));
    _vRight.set(Math.cos(opts.yaw), 0, -Math.sin(opts.yaw));

    // Preserve exact rigid bone lengths even when crouching (no Y squashing that collapses joints!)
    for (const bone of this.boneList) {
      _vOff.copy(bone.localOffset);
      _vOff.applyQuaternion(_qBase);

      bone.body.position.set(opts.feetPos.x + _vOff.x, opts.feetPos.y + _vOff.y, opts.feetPos.z + _vOff.z);
      bone.body.quaternion.set(_qBase.x, _qBase.y, _qBase.z, _qBase.w);
      bone.body.velocity.set(opts.baseVelocity.x, Math.max(0, opts.baseVelocity.y), opts.baseVelocity.z);
      bone.body.angularVelocity.set(0, 0, 0);
      bone.body.force.setZero();
      bone.body.torque.setZero();
      bone.body.wakeUp();

      if (bone.name === 'head') {
        _qEuler.set(opts.pitch * 0.35, opts.yaw, 0, 'YXZ');
        _qTmp.setFromEuler(_qEuler);
        bone.body.quaternion.set(_qTmp.x, _qTmp.y, _qTmp.z, _qTmp.w);
      }

      this.world.addBody(bone.body);
    }

    for (const c of this.constraints) {
      this.world.addConstraint(c);
    }

    // Apply physical knockdown impulse distributed proportionally across the skeleton so joints stay intact
    const dir = _vTmp.copy(opts.impulseDir);
    dir.y = 0;
    if (dir.lengthSq() < 0.0001) dir.copy(_vFwd).negate();
    dir.normalize();

    const s = Math.min(1.65, Math.max(0.4, opts.impulseStrength));
    const pushBone = (bone: RagdollBone, dvX: number, dvY: number, dvZ: number, rel?: CANNON.Vec3) => {
      const m = bone.body.mass;
      bone.body.applyImpulse(
        new CANNON.Vec3(dvX * m, dvY * m, dvZ * m),
        rel ?? new CANNON.Vec3(0, 0, 0),
      );
    };

    if (opts.reason === 'recoil') {
      const handSign = opts.hand === 'left' ? -1 : 1;
      const shoulderBone = opts.hand === 'left' ? this.bones.upperArmL : this.bones.upperArmR;
      const shoulderRel = new CANNON.Vec3(_vRight.x * handSign * 0.18, 0.12, _vRight.z * handSign * 0.18);
      // Coherent backward topple (upper body leads, hips & legs follow smoothly)
      pushBone(this.bones.torso, dir.x * 3.4 * s, 0.85 * s, dir.z * 3.4 * s, shoulderRel);
      pushBone(this.bones.head, dir.x * 3.6 * s, 0.9 * s, dir.z * 3.6 * s);
      pushBone(shoulderBone, dir.x * 3.8 * s, 0.95 * s, dir.z * 3.8 * s);
      pushBone(this.bones.upperArmL, dir.x * 2.7 * s, 0.7 * s, dir.z * 2.7 * s);
      pushBone(this.bones.upperArmR, dir.x * 2.7 * s, 0.7 * s, dir.z * 2.7 * s);
      pushBone(this.bones.forearmL, dir.x * 2.4 * s, 0.65 * s, dir.z * 2.4 * s);
      pushBone(this.bones.forearmR, dir.x * 2.4 * s, 0.65 * s, dir.z * 2.4 * s);
      pushBone(this.bones.pelvis, dir.x * 2.1 * s, 0.6 * s, dir.z * 2.1 * s);
      pushBone(this.bones.thighL, dir.x * 1.15 * s, 0.4 * s, dir.z * 1.15 * s);
      pushBone(this.bones.thighR, dir.x * 1.15 * s, 0.4 * s, dir.z * 1.15 * s);
      pushBone(this.bones.shinL, dir.x * 0.35 * s, 0.25 * s, dir.z * 0.35 * s);
      pushBone(this.bones.shinR, dir.x * 0.35 * s, 0.25 * s, dir.z * 0.35 * s);
    } else if (opts.reason === 'slip') {
      const primaryShin = opts.slipSide === 'left' ? this.bones.shinL : this.bones.shinR;
      const primaryThigh = opts.slipSide === 'left' ? this.bones.thighL : this.bones.thighR;
      const otherShin = opts.slipSide === 'left' ? this.bones.shinR : this.bones.shinL;
      const otherThigh = opts.slipSide === 'left' ? this.bones.thighR : this.bones.thighL;
      const latSign = opts.slipSide === 'left' ? -1 : 1;

      // Feet slip forward together while upper body pitches back cleanly
      pushBone(primaryShin, dir.x * 3.1 * s + _vRight.x * latSign * 0.55 * s, 1.1 * s, dir.z * 3.1 * s + _vRight.z * latSign * 0.55 * s);
      pushBone(primaryThigh, dir.x * 2.3 * s, 0.85 * s, dir.z * 2.3 * s);
      pushBone(otherShin, dir.x * 2.0 * s, 0.7 * s, dir.z * 2.0 * s);
      pushBone(otherThigh, dir.x * 1.5 * s, 0.55 * s, dir.z * 1.5 * s);
      pushBone(this.bones.pelvis, dir.x * 0.6 * s, 0.4 * s, dir.z * 0.6 * s);
      pushBone(this.bones.torso, -dir.x * 1.6 * s, 0.35 * s, -dir.z * 1.6 * s);
      pushBone(this.bones.head, -dir.x * 1.85 * s, 0.25 * s, -dir.z * 1.85 * s);
      pushBone(this.bones.upperArmL, -dir.x * 1.3 * s, 0.5 * s, -dir.z * 1.3 * s);
      pushBone(this.bones.upperArmR, -dir.x * 1.3 * s, 0.5 * s, -dir.z * 1.3 * s);
    } else {
      // Bullet / external hit: lighter base stagger so localized bullet momentum visibly drives the fall!
      const baseScale = opts.bulletImpulse !== undefined ? 0.45 : s;
      pushBone(this.bones.torso, dir.x * 1.9 * baseScale, 0.45 * baseScale, dir.z * 1.9 * baseScale);
      pushBone(this.bones.head, dir.x * 2.0 * baseScale, 0.4 * baseScale, dir.z * 2.0 * baseScale);
      pushBone(this.bones.pelvis, dir.x * 1.4 * baseScale, 0.35 * baseScale, dir.z * 1.4 * baseScale);
      pushBone(this.bones.thighL, dir.x * 0.8 * baseScale, 0.25 * baseScale, dir.z * 0.8 * baseScale);
      pushBone(this.bones.thighR, dir.x * 0.8 * baseScale, 0.25 * baseScale, dir.z * 0.8 * baseScale);
      pushBone(this.bones.upperArmL, dir.x * 1.4 * baseScale, 0.3 * baseScale, dir.z * 1.4 * baseScale);
      pushBone(this.bones.upperArmR, dir.x * 1.4 * baseScale, 0.3 * baseScale, dir.z * 1.4 * baseScale);
      if (opts.hitBone && opts.bulletImpulse && opts.bulletImpulse > 0) {
        const anchor = opts.hitPoint ?? new THREE.Vector3(
          this.bones[opts.hitBone].body.position.x,
          this.bones[opts.hitBone].body.position.y,
          this.bones[opts.hitBone].body.position.z,
        );
        this.applyBulletImpulse(opts.hitBone, anchor, opts.impulseDir, opts.bulletImpulse);
      }
    }

    this.debugGroup.visible = this.debugVisible;
  }

  /**
   * Transfers real projectile momentum & torque directly into the struck ragdoll bone
   * (with subtle follow-through into the core torso/pelvis so limb shots rock the body naturally).
   */
  public applyBulletImpulse(
    boneName: RagdollBoneName,
    worldPoint: THREE.Vector3,
    rayDir: THREE.Vector3,
    weaponImpulse: number,
  ): void {
    if (!this.active) return;
    const bone = this.bones[boneName];
    if (!bone) return;

    const dir = _vTmp.copy(rayDir);
    if (dir.lengthSq() < 0.0001) return;
    dir.normalize();

    // Calibrate weapon specs (PM 4.2, AK 7.4, TOZ pellet 3.1, KSVK 34.0) to crisp ragdoll momentum (N·s)
    const rawForce = THREE.MathUtils.clamp(weaponImpulse * 11.5, 22, 340);
    const upLift = THREE.MathUtils.clamp(rawForce * 0.16, 4, 48);

    // Wake every bone in the chain so the force propagates smoothly through joints
    for (const b of this.boneList) {
      b.body.wakeUp();
    }

    // Clamp lever arm so grazing hits produce authentic spin without explosive angular velocity
    const rx = THREE.MathUtils.clamp(worldPoint.x - bone.body.position.x, -0.24, 0.24);
    const ry = THREE.MathUtils.clamp(worldPoint.y - bone.body.position.y, -0.24, 0.24);
    const rz = THREE.MathUtils.clamp(worldPoint.z - bone.body.position.z, -0.24, 0.24);

    // Scale local impulse gently by bone mass floor so a KSVK hit on a tiny forearm kicks it hard without ripping the rig
    const massFactor = THREE.MathUtils.clamp(bone.body.mass / 8.0, 0.55, 1.4);
    const localForce = rawForce * massFactor;
    bone.body.applyImpulse(
      new CANNON.Vec3(dir.x * localForce, dir.y * localForce + upLift, dir.z * localForce),
      new CANNON.Vec3(rx, ry, rz),
    );

    // Follow-through momentum into torso & pelvis so hitting extremities convincingly shifts the whole body
    const coreForce = rawForce * (boneName === 'torso' || boneName === 'pelvis' ? 0.18 : 0.34);
    const coreImp = new CANNON.Vec3(dir.x * coreForce, dir.y * coreForce + upLift * 0.45, dir.z * coreForce);
    if (boneName !== 'torso') {
      this.bones.torso.body.applyImpulse(coreImp, new CANNON.Vec3(0, 0, 0));
    }
    if (boneName !== 'pelvis') {
      this.bones.pelvis.body.applyImpulse(
        new CANNON.Vec3(coreImp.x * 0.72, coreImp.y * 0.65, coreImp.z * 0.72),
        new CANNON.Vec3(0, 0, 0),
      );
    }

    // Immediate anti-explosion guard for heavy multi-pellet / KSVK impacts
    const MAX_V = 12;
    const MAX_W = 14;
    for (const b of this.boneList) {
      const v = b.body.velocity;
      const sp = Math.hypot(v.x, v.y, v.z);
      if (sp > MAX_V) {
        const sc = MAX_V / sp;
        v.x *= sc;
        v.y *= sc;
        v.z *= sc;
      }
      const w = b.body.angularVelocity;
      const ws = Math.hypot(w.x, w.y, w.z);
      if (ws > MAX_W) {
        const wc = MAX_W / ws;
        w.x *= wc;
        w.y *= wc;
        w.z *= wc;
      }
    }
  }

  public update(dt: number, getSupportY?: (x: number, z: number, y: number) => number): void {
    if (!this.active) return;
    this.activeTime += dt;

    // Gentle safety clamp + strong floor-contact friction so fallen bodies stop decisively instead of skating
    const floorDrag = Math.exp(-dt * 10.5);
    const floorSpinDrag = Math.exp(-dt * 9.0);
    const MAX_BONE_SPEED = 12;
    for (const bone of this.boneList) {
      const p = bone.body.position;
      const v = bone.body.velocity;
      // Anti-tunneling velocity guard so extreme joint impulses can never blast limbs through thin walls
      const speed = Math.hypot(v.x, v.y, v.z);
      if (speed > MAX_BONE_SPEED) {
        const s = MAX_BONE_SPEED / speed;
        v.x *= s;
        v.y *= s;
        v.z *= s;
      }

      if (p.y < 0.08) {
        p.y = 0.08;
        if (v.y < 0) v.y *= -0.04;
      }
      if (p.x < this.roomBounds.minX + 0.12) {
        p.x = this.roomBounds.minX + 0.12;
        if (v.x < 0) v.x *= -0.06;
      }
      if (this.mode === 'hideout') {
        const inRangeLane = p.z >= -8.65 && p.z <= -3.15;
        if (!inRangeLane && p.x > this.roomBounds.maxX - 0.12) {
          p.x = this.roomBounds.maxX - 0.12;
          if (v.x > 0) v.x *= -0.06;
        } else if (inRangeLane && p.x > 30.0) {
          p.x = 30.0;
          if (v.x > 0) v.x *= -0.06;
        }
      } else if (p.x > this.roomBounds.maxX - 0.12) {
        p.x = this.roomBounds.maxX - 0.12;
        if (v.x > 0) v.x *= -0.06;
      }
      if (p.z < this.roomBounds.minZ + 0.12) {
        p.z = this.roomBounds.minZ + 0.12;
        if (v.z < 0) v.z *= -0.06;
      }
      if (this.mode === 'hideout') {
        const inParkourWing = p.x >= -1.6 && p.x <= 10.6 && p.z > this.roomBounds.maxZ - 0.5;
        if (!inParkourWing && p.z > this.roomBounds.maxZ - 0.12) {
          p.z = this.roomBounds.maxZ - 0.12;
          if (v.z > 0) v.z *= -0.06;
        } else if (inParkourWing && p.z > 26.6) {
          p.z = 26.6;
          if (v.z > 0) v.z *= -0.06;
        }
      } else if (p.z > this.roomBounds.maxZ - 0.12) {
        p.z = this.roomBounds.maxZ - 0.12;
        if (v.z > 0) v.z *= -0.06;
      }

      // Realistic gritty concrete sliding/rolling friction on EVERY floor/slab level (Tunnel, 1F, 2F, 3F, Skybridge, Parkour)
      const supportY = getSupportY ? getSupportY(p.x, p.z, p.y) : 0;
      if (p.y - supportY < 0.28 && Math.abs(v.y) < 0.75) {
        v.x *= floorDrag;
        v.z *= floorDrag;
        if (Math.hypot(v.x, v.z) < 0.04) {
          v.x = 0;
          v.z = 0;
        }
        bone.body.angularVelocity.scale(floorSpinDrag, bone.body.angularVelocity);
      }

      // Subtle extra angular damping after initial impact so ragdoll settles naturally
      if (this.activeTime > 0.45) {
        bone.body.angularVelocity.scale(Math.max(0.68, 1 - dt * 2.2), bone.body.angularVelocity);
      }
    }

    // Hard topological fail-safe so joints can never pull apart or collapse even on wall slams
    this.enforceJointAnchors();

    if (this.debugVisible) {
      for (const bone of this.boneList) {
        if (!bone.debugMesh) continue;
        const p = bone.body.position;
        bone.debugMesh.position.set(p.x, p.y, p.z);
        bone.debugMesh.quaternion.set(
          bone.body.quaternion.x,
          bone.body.quaternion.y,
          bone.body.quaternion.z,
          bone.body.quaternion.w,
        );
      }
    }
  }

  public getHeadSpeed(): number {
    if (!this.active) return 0;
    const v = this.bones.pelvis.body.velocity;
    return Math.hypot(v.x, v.y, v.z);
  }

  public getHeadCameraPose(outPos: THREE.Vector3, outQuat: THREE.Quaternion, floorY = 0): void {
    const h = this.bones.head.body;
    outPos.set(h.position.x, Math.max(floorY + 0.22, h.position.y + 0.06), h.position.z);
    outQuat.set(h.quaternion.x, h.quaternion.y, h.quaternion.z, h.quaternion.w);
    // Shift camera slightly forward out of skull sphere so we don't see inside neck collar
    _vFwd.set(0, 0, -0.09).applyQuaternion(outQuat);
    outPos.add(_vFwd);
    outPos.y = Math.max(floorY + 0.2, outPos.y);
  }

  public getRecoveryPose(outPos: THREE.Vector3): number {
    const p = this.bones.pelvis.body.position;
    outPos.set(p.x, 0, p.z);
    const tq = this.bones.torso.body.quaternion;
    _qTmp.set(tq.x, tq.y, tq.z, tq.w);
    _vFwd.set(0, 0, -1).applyQuaternion(_qTmp);
    if (Math.hypot(_vFwd.x, _vFwd.z) < 0.05) {
      _vFwd.set(0, 1, 0).applyQuaternion(_qTmp);
    }
    return Math.atan2(-_vFwd.x, -_vFwd.z);
  }

  public computeLocalQuat(
    parentName: RagdollBoneName,
    childName: RagdollBoneName,
    outQuat: THREE.Quaternion,
  ): void {
    const pq = this.bones[parentName].body.quaternion;
    const cq = this.bones[childName].body.quaternion;
    _qInv.set(pq.x, pq.y, pq.z, pq.w).invert();
    outQuat.set(cq.x, cq.y, cq.z, cq.w).premultiply(_qInv);
  }

  public deactivate(): void {
    if (!this.active) return;
    this.active = false;
    for (const c of this.constraints) {
      this.world.removeConstraint(c);
    }
    for (const bone of this.boneList) {
      this.world.removeBody(bone.body);
    }
    this.debugGroup.visible = false;
  }

  public dispose(): void {
    this.deactivate();
    this.debugGroup.traverse((obj) => {
      if ((obj as THREE.LineSegments).isLineSegments) {
        (obj as THREE.LineSegments).geometry.dispose();
        ((obj as THREE.LineSegments).material as THREE.Material).dispose();
      }
    });
  }
}
