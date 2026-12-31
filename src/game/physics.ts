import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { PropMaterialSound } from './types';

export type ColliderShapeSpec =
  | {
      kind: 'box';
      width: number;
      height: number;
      depth: number;
      offset?: [number, number, number];
      euler?: [number, number, number];
    }
  | {
      kind: 'cylinder';
      radiusTop: number;
      radiusBottom: number;
      height: number;
      segments?: number;
      offset?: [number, number, number];
      euler?: [number, number, number];
    };

export interface DynamicProp {
  id: string;
  label: string;
  mesh: THREE.Object3D;
  body: CANNON.Body;
  sound: PropMaterialSound;
  mass: number;
  approxRadius: number;
  lastImpactAt: number;
  defaultPos: THREE.Vector3;
  defaultQuat: THREE.Quaternion;
  debugMesh?: THREE.Object3D;
}

export interface StaticBodyRecord {
  id: string;
  body: CANNON.Body;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  active: boolean;
  debugMesh?: THREE.Object3D;
}

export interface PhysicsRoomBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  ceilingY: number;
}

const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 4;

// Collision filter groups so a grabbed prop never fights the player's own capsule
const GROUP_DEFAULT = 1;
const GROUP_PLAYER = 2;
const GROUP_HELD = 4;

const _tmpVec = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _box3 = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

function buildCannonShape(spec: ColliderShapeSpec): CANNON.Shape {
  if (spec.kind === 'box') {
    return new CANNON.Box(new CANNON.Vec3(spec.width * 0.5, spec.height * 0.5, spec.depth * 0.5));
  }
  return new CANNON.Cylinder(spec.radiusTop, spec.radiusBottom, spec.height, spec.segments ?? 16);
}

function estimateApproxRadius(shapes: ColliderShapeSpec[]): number {
  let maxR = 0.12;
  for (const s of shapes) {
    const r =
      s.kind === 'box'
        ? Math.hypot(s.width * 0.5, s.depth * 0.5)
        : Math.max(s.radiusTop, s.radiusBottom);
    if (r > maxR) maxR = r;
  }
  return maxR;
}

function buildDebugObjectForShape(spec: ColliderShapeSpec, color: number): THREE.Object3D {
  const geo =
    spec.kind === 'box'
      ? new THREE.BoxGeometry(spec.width, spec.height, spec.depth)
      : new THREE.CylinderGeometry(spec.radiusTop, spec.radiusBottom, spec.height, spec.segments ?? 16);
  const edges = new THREE.EdgesGeometry(geo);
  geo.dispose();
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.85,
    depthTest: true,
  });
  const line = new THREE.LineSegments(edges, mat);
  if (spec.offset) line.position.set(spec.offset[0], spec.offset[1], spec.offset[2]);
  if (spec.euler) line.rotation.set(spec.euler[0], spec.euler[1], spec.euler[2]);
  return line;
}

export class BunkerPhysics {
  public readonly bounds: PhysicsRoomBounds = {
    minX: -11.82,
    maxX: 11.82,
    minZ: -8.82,
    maxZ: 8.82,
    ceilingY: 3.78,
  };

  public readonly world: CANNON.World;
  public readonly props: DynamicProp[] = [];
  public readonly staticRecords: StaticBodyRecord[] = [];
  public readonly debugGroup = new THREE.Group();
  public onImpact?: (sound: PropMaterialSound, speed: number, pos?: { x: number; y: number; z: number }) => void;

  private readonly materials: Record<'concrete' | PropMaterialSound, CANNON.Material>;
  private readonly playerBody: CANNON.Body;
  private accumulator = 0;
  private debugVisible = false;

  constructor() {
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -9.82, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;
    (this.world.solver as CANNON.GSSolver).iterations = 12;
    (this.world.solver as CANNON.GSSolver).tolerance = 0.001;

    this.debugGroup.visible = false;

    this.materials = {
      concrete: new CANNON.Material('concrete'),
      wood: new CANNON.Material('wood'),
      metal: new CANNON.Material('metal'),
      glass: new CANNON.Material('glass'),
      rubber: new CANNON.Material('rubber'),
      plastic: new CANNON.Material('plastic'),
    };

    this.world.defaultContactMaterial.friction = 0.55;
    this.world.defaultContactMaterial.restitution = 0.08;

    const addPair = (
      a: keyof typeof this.materials,
      b: keyof typeof this.materials,
      friction: number,
      restitution: number,
    ) => {
      this.world.addContactMaterial(
        new CANNON.ContactMaterial(this.materials[a], this.materials[b], {
          friction,
          restitution,
          contactEquationStiffness: 1e7,
          contactEquationRelaxation: 3,
        }),
      );
    };

    // Realistic surface pairings
    addPair('concrete', 'wood', 0.65, 0.08);
    addPair('concrete', 'metal', 0.45, 0.14);
    addPair('concrete', 'glass', 0.35, 0.18);
    addPair('concrete', 'rubber', 0.88, 0.44);
    addPair('concrete', 'plastic', 0.52, 0.12);
    addPair('wood', 'wood', 0.62, 0.07);
    addPair('wood', 'metal', 0.48, 0.12);
    addPair('wood', 'glass', 0.32, 0.16);
    addPair('metal', 'metal', 0.38, 0.18);
    addPair('metal', 'glass', 0.25, 0.22);
    addPair('rubber', 'metal', 0.82, 0.38);
    addPair('rubber', 'wood', 0.84, 0.36);

    // Build exact bunker room shell planes (floor, ceiling, 4 walls)
    const addPlane = (pos: [number, number, number], euler: [number, number, number]) => {
      const b = new CANNON.Body({
        mass: 0,
        material: this.materials.concrete,
        collisionFilterGroup: GROUP_DEFAULT,
        collisionFilterMask: GROUP_DEFAULT | GROUP_HELD,
      });
      b.addShape(new CANNON.Plane());
      b.position.set(pos[0], pos[1], pos[2]);
      b.quaternion.setFromEuler(euler[0], euler[1], euler[2]);
      this.world.addBody(b);
    };

    addPlane([0, 0, 0], [-Math.PI / 2, 0, 0]);
    addPlane([0, this.bounds.ceilingY, 0], [Math.PI / 2, 0, 0]);
    addPlane([0, 0, this.bounds.minZ], [0, 0, 0]);
    addPlane([0, 0, this.bounds.maxZ], [0, Math.PI, 0]);
    addPlane([this.bounds.minX, 0, 0], [0, Math.PI / 2, 0]);
    // East wall is segmented with static boxes to leave the shooting range doorway open (z ∈ [-7.4, -3.8], y ∈ [0, 2.8])
    this.addStaticBox('wall_east_south', 12.0, 2.6, 0.36, 12.8, 3.8, 1.9);
    this.addStaticBox('wall_east_north', 12.0, -8.2, 0.36, 1.6, 3.8, 1.9);
    this.addStaticBox('wall_east_lintel', 12.0, -5.6, 0.36, 3.6, 1.0, 3.3);

    // Kinematic player capsule driven by real player velocity so walking pushes/tips props!
    this.playerBody = new CANNON.Body({
      mass: 0,
      type: CANNON.Body.KINEMATIC,
      material: this.materials.rubber,
      position: new CANNON.Vec3(0, 0.85, 5.2),
      collisionFilterGroup: GROUP_PLAYER,
      collisionFilterMask: GROUP_DEFAULT,
    });
    this.playerBody.addShape(new CANNON.Cylinder(0.38, 0.38, 1.65, 12));
    this.world.addBody(this.playerBody);
  }

  public setDebugVisible(visible: boolean): void {
    this.debugVisible = visible;
    this.debugGroup.visible = visible;
    if (visible) {
      for (const p of this.props) {
        if (p.debugMesh) {
          p.debugMesh.position.copy(p.mesh.position);
          p.debugMesh.quaternion.copy(p.mesh.quaternion);
        }
      }
    }
  }

  public addStaticBox(
    id: string,
    cx: number,
    cz: number,
    width: number,
    depth: number,
    height: number,
    centerY?: number,
    rotationY = 0,
  ): StaticBodyRecord {
    const cy = centerY ?? height * 0.5;
    const body = new CANNON.Body({
      mass: 0,
      material: this.materials.concrete,
      position: new CANNON.Vec3(cx, cy, cz),
      collisionFilterGroup: GROUP_DEFAULT,
      collisionFilterMask: GROUP_DEFAULT | GROUP_HELD,
    });
    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), rotationY);
    const spec: ColliderShapeSpec = { kind: 'box', width, height, depth };
    body.addShape(buildCannonShape(spec));
    this.world.addBody(body);

    const debugMesh = buildDebugObjectForShape(spec, 0x45a8d4);
    debugMesh.position.set(cx, cy, cz);
    debugMesh.rotation.y = rotationY;
    this.debugGroup.add(debugMesh);

    const rec: StaticBodyRecord = {
      id,
      body,
      minX: cx - width * 0.5,
      maxX: cx + width * 0.5,
      minZ: cz - depth * 0.5,
      maxZ: cz + depth * 0.5,
      minY: cy - height * 0.5,
      maxY: cy + height * 0.5,
      active: true,
      debugMesh,
    };
    this.staticRecords.push(rec);
    return rec;
  }

  public addStaticCylinder(
    id: string,
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    height: number,
  ): StaticBodyRecord {
    const body = new CANNON.Body({
      mass: 0,
      material: this.materials.metal,
      position: new CANNON.Vec3(cx, cy, cz),
      collisionFilterGroup: GROUP_DEFAULT,
      collisionFilterMask: GROUP_DEFAULT | GROUP_HELD,
    });
    const spec: ColliderShapeSpec = {
      kind: 'cylinder',
      radiusTop: radius,
      radiusBottom: radius,
      height,
      segments: 16,
    };
    body.addShape(buildCannonShape(spec));
    this.world.addBody(body);

    const debugMesh = buildDebugObjectForShape(spec, 0x45a8d4);
    debugMesh.position.set(cx, cy, cz);
    this.debugGroup.add(debugMesh);

    const rec: StaticBodyRecord = {
      id,
      body,
      minX: cx - radius,
      maxX: cx + radius,
      minZ: cz - radius,
      maxZ: cz + radius,
      minY: cy - height * 0.5,
      maxY: cy + height * 0.5,
      active: true,
      debugMesh,
    };
    this.staticRecords.push(rec);
    return rec;
  }

  public addStaticFromObject(id: string, obj: THREE.Object3D, pad = 0): StaticBodyRecord | null {
    obj.updateMatrixWorld(true);
    _box3.setFromObject(obj);
    if (_box3.isEmpty()) return null;
    _box3.getSize(_size);
    _box3.getCenter(_center);
    return this.addStaticBox(
      id,
      _center.x,
      _center.z,
      Math.max(0.04, _size.x + pad * 2),
      Math.max(0.04, _size.z + pad * 2),
      Math.max(0.04, _size.y + pad * 2),
      _center.y,
    );
  }

  public setStaticActiveByPrefix(prefix: string, active: boolean): void {
    for (const rec of this.staticRecords) {
      if (!rec.id.startsWith(prefix)) continue;
      if (rec.active === active) continue;
      rec.active = active;
      if (active) {
        this.world.addBody(rec.body);
      } else {
        this.world.removeBody(rec.body);
      }
      if (rec.debugMesh) rec.debugMesh.visible = active;
    }
  }

  public addDynamicProp(params: {
    id: string;
    label: string;
    mesh: THREE.Object3D;
    shapes: ColliderShapeSpec[];
    mass: number;
    sound: PropMaterialSound;
    position: [number, number, number];
    euler?: [number, number, number];
    linearDamping?: number;
    angularDamping?: number;
  }): DynamicProp {
    const body = new CANNON.Body({
      mass: params.mass,
      material: this.materials[params.sound],
      position: new CANNON.Vec3(params.position[0], params.position[1], params.position[2]),
      linearDamping: params.linearDamping ?? 0.08,
      angularDamping: params.angularDamping ?? 0.14,
      allowSleep: true,
      sleepSpeedLimit: 0.14,
      sleepTimeLimit: 0.65,
      collisionFilterGroup: GROUP_DEFAULT,
      collisionFilterMask: GROUP_DEFAULT | GROUP_PLAYER | GROUP_HELD,
    });

    if (params.euler) {
      body.quaternion.setFromEuler(params.euler[0], params.euler[1], params.euler[2]);
    }

    const debugContainer = new THREE.Group();
    for (const spec of params.shapes) {
      const shape = buildCannonShape(spec);
      const offset = spec.offset ? new CANNON.Vec3(spec.offset[0], spec.offset[1], spec.offset[2]) : undefined;
      const orient = spec.euler
        ? new CANNON.Quaternion().setFromEuler(spec.euler[0], spec.euler[1], spec.euler[2])
        : undefined;
      body.addShape(shape, offset, orient);
      debugContainer.add(buildDebugObjectForShape(spec, 0xd8a648));
    }

    body.updateMassProperties();
    this.debugGroup.add(debugContainer);

    const record: DynamicProp = {
      id: params.id,
      label: params.label,
      mesh: params.mesh,
      body,
      sound: params.sound,
      mass: params.mass,
      approxRadius: estimateApproxRadius(params.shapes),
      lastImpactAt: 0,
      defaultPos: new THREE.Vector3(params.position[0], params.position[1], params.position[2]),
      defaultQuat: new THREE.Quaternion(
        body.quaternion.x,
        body.quaternion.y,
        body.quaternion.z,
        body.quaternion.w,
      ),
      debugMesh: debugContainer,
    };

    body.addEventListener('collide', (ev: { contact: CANNON.ContactEquation }) => {
      const impact = Math.abs(ev.contact.getImpactVelocityAlongNormal());
      if (impact < 0.75) return;
      const now = performance.now() / 1000;
      if (now - record.lastImpactAt < 0.11) return;
      record.lastImpactAt = now;
      this.onImpact?.(record.sound, impact, { x: body.position.x, y: body.position.y, z: body.position.z });
    });

    this.world.addBody(body);
    this.props.push(record);
    this.syncMeshFromBody(record);
    return record;
  }

  public setPropHeld(prop: DynamicProp | null, held: boolean): void {
    if (!prop) return;
    if (held) {
      prop.body.collisionFilterGroup = GROUP_HELD;
      prop.body.collisionFilterMask = GROUP_DEFAULT; // collides with room/tables/other props, NEVER fights player capsule
      prop.body.wakeUp();
    } else {
      prop.body.collisionFilterGroup = GROUP_DEFAULT;
      prop.body.collisionFilterMask = GROUP_DEFAULT | GROUP_PLAYER | GROUP_HELD;
      prop.body.wakeUp();
    }
  }

  private syncMeshFromBody(p: DynamicProp): void {
    p.mesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
    p.mesh.quaternion.set(
      p.body.quaternion.x,
      p.body.quaternion.y,
      p.body.quaternion.z,
      p.body.quaternion.w,
    );
    if (p.debugMesh && this.debugVisible) {
      p.debugMesh.position.copy(p.mesh.position);
      p.debugMesh.quaternion.copy(p.mesh.quaternion);
    }
  }

  public resolvePlayerPosition(
    pos: THREE.Vector3,
    radius: number,
    playerHeight: number,
    playerVel: THREE.Vector3,
  ): void {
    if (pos.x < this.bounds.minX + radius) {
      pos.x = this.bounds.minX + radius;
      playerVel.x = Math.max(0, playerVel.x);
    }
    const inDoorwayOrRange = pos.z >= -7.35 && pos.z <= -3.85;
    if (pos.x > 11.45 && pos.x < 12.4 && !inDoorwayOrRange) {
      if (pos.x < 12.0) {
        pos.x = this.bounds.maxX - radius;
        playerVel.x = Math.min(0, playerVel.x);
      }
    }
    if (pos.x > 30.2 - radius) {
      pos.x = 30.2 - radius;
      playerVel.x = Math.min(0, playerVel.x);
    }
    if (pos.x <= 12.05) {
      if (pos.z < this.bounds.minZ + radius) {
        pos.z = this.bounds.minZ + radius;
        playerVel.z = Math.max(0, playerVel.z);
      } else if (pos.z > this.bounds.maxZ - radius) {
        pos.z = this.bounds.maxZ - radius;
        playerVel.z = Math.min(0, playerVel.z);
      }
    } else {
      if (pos.z < -8.62 + radius) {
        pos.z = -8.62 + radius;
        playerVel.z = Math.max(0, playerVel.z);
      } else if (pos.z > -3.08 - radius) {
        pos.z = -3.08 - radius;
        playerVel.z = Math.min(0, playerVel.z);
      }
    }

    const playerFeetY = pos.y - playerHeight;
    for (let i = 0; i < this.staticRecords.length; i++) {
      const c = this.staticRecords[i];
      if (!c.active) continue;
      if (playerFeetY >= c.maxY - 0.1 || pos.y <= c.minY + 0.05) continue;

      const closestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          const nx = dx / dist;
          const nz = dz / dist;
          pos.x += nx * push;
          pos.z += nz * push;
          const vn = playerVel.x * nx + playerVel.z * nz;
          if (vn < 0) {
            playerVel.x -= vn * nx;
            playerVel.z -= vn * nz;
          }
        } else {
          const dl = Math.abs(pos.x - c.minX);
          const dr = Math.abs(c.maxX - pos.x);
          const dt = Math.abs(c.minZ - pos.z);
          const db = Math.abs(c.maxZ - pos.z);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) pos.x = c.minX - radius;
          else if (m === dr) pos.x = c.maxX + radius;
          else if (m === dt) pos.z = c.minZ - radius;
          else pos.z = c.maxZ + radius;
        }
      }
    }
  }

  public step(
    dt: number,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    playerHeight: number,
    heldPropId: string | null,
    holdTarget: THREE.Vector3 | null,
    holdCameraQuat: THREE.Quaternion | null,
  ): void {
    const safeDt = Math.min(dt, 0.05);

    // Sync kinematic player capsule position AND real linear velocity so cannon-es transfers momentum!
    const playerCenterY = Math.max(0.82, playerPos.y - playerHeight * 0.5);
    this.playerBody.position.set(playerPos.x, playerCenterY, playerPos.z);
    this.playerBody.velocity.set(playerVel.x, 0, playerVel.z);

    // Wake nearby sleeping props and apply realistic directional contact kick when the player walks into them
    const playerSpeed = Math.hypot(playerVel.x, playerVel.z);
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      if (p.id === heldPropId) continue;
      const dx = p.body.position.x - playerPos.x;
      const dz = p.body.position.z - playerPos.z;
      const hitDist = p.approxRadius + 0.44;
      const distSq = dx * dx + dz * dz;
      const vertClose = p.body.position.y < playerPos.y + 0.2;
      if (distSq < hitDist * hitDist && vertClose) {
        p.body.wakeUp();
        if (playerSpeed > 0.35 && distSq > 1e-5) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          // How strongly the player is walking INTO the object
          const approach = playerVel.x * nx + playerVel.z * nz;
          if (approach > 0.15) {
            const massScale = Math.min(1.0, p.mass * 0.12 + 0.3);
            const impulseStrength = Math.min(approach * 2.2, 7.5) * safeDt * 18 * massScale;
            // Apply impulse slightly above center for tall objects so drums/crates realistically tip over!
            const relY = p.mass > 10 ? 0.18 : 0.06;
            p.body.applyImpulse(
              new CANNON.Vec3(nx * impulseStrength, Math.min(0.45, impulseStrength * 0.08), nz * impulseStrength),
              new CANNON.Vec3(0, relY, 0),
            );
          }
        }
      }
    }

    // Smooth velocity-driven spring for grabbed object (feels crisp like Half-Life 2 / Tarkov!)
    if (heldPropId && holdTarget) {
      const held = this.props.find((p) => p.id === heldPropId);
      if (held) {
        held.body.wakeUp();
        const dx = holdTarget.x - held.body.position.x;
        const dy = holdTarget.y - held.body.position.y;
        const dz = holdTarget.z - held.body.position.z;
        const maxSpeed = 14;
        const stiffness = 13.5;
        held.body.velocity.set(
          Math.max(-maxSpeed, Math.min(maxSpeed, dx * stiffness)),
          Math.max(-maxSpeed, Math.min(maxSpeed, dy * stiffness)),
          Math.max(-maxSpeed, Math.min(maxSpeed, dz * stiffness)),
        );
        held.body.angularVelocity.scale(0.84, held.body.angularVelocity);
        if (holdCameraQuat) {
          _tmpQuat.set(
            held.body.quaternion.x,
            held.body.quaternion.y,
            held.body.quaternion.z,
            held.body.quaternion.w,
          );
          _tmpVec.set(0, 1, 0).applyQuaternion(_tmpQuat);
          held.body.torque.x += -_tmpVec.z * held.mass * 0.85;
          held.body.torque.z += _tmpVec.x * held.mass * 0.85;
        }
      }
    }

    // Fixed-timestep simulation accumulator (60 Hz)
    this.accumulator += safeDt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      this.world.step(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (this.accumulator > FIXED_DT * 2) this.accumulator = 0;

    for (let i = 0; i < this.props.length; i++) {
      this.syncMeshFromBody(this.props[i]);
    }
  }

  public throwProp(prop: DynamicProp, direction: THREE.Vector3): void {
    this.setPropHeld(prop, false);
    const speed = Math.max(7.2, Math.min(13.5, 11.2 / Math.sqrt(Math.max(0.7, prop.mass * 0.22))));
    prop.body.velocity.set(direction.x * speed, direction.y * speed + 1.85, direction.z * speed);
    prop.body.angularVelocity.set(
      (Math.random() - 0.5) * 4.5,
      (Math.random() - 0.5) * 3.5,
      (Math.random() - 0.5) * 4.5,
    );
  }

  public applyBulletImpulse(
    prop: DynamicProp,
    worldPoint: THREE.Vector3,
    direction: THREE.Vector3,
    strength: number,
  ): void {
    prop.body.wakeUp();
    const imp = new CANNON.Vec3(
      direction.x * strength,
      direction.y * strength + strength * 0.14,
      direction.z * strength,
    );
    const rel = new CANNON.Vec3(
      worldPoint.x - prop.body.position.x,
      worldPoint.y - prop.body.position.y,
      worldPoint.z - prop.body.position.z,
    );
    prop.body.applyImpulse(imp, rel);
  }

  public resetProps(): void {
    for (const p of this.props) {
      this.setPropHeld(p, false);
      p.body.position.set(p.defaultPos.x, p.defaultPos.y, p.defaultPos.z);
      p.body.quaternion.set(p.defaultQuat.x, p.defaultQuat.y, p.defaultQuat.z, p.defaultQuat.w);
      p.body.velocity.setZero();
      p.body.angularVelocity.setZero();
      p.body.force.setZero();
      p.body.torque.setZero();
      p.body.wakeUp();
      this.syncMeshFromBody(p);
    }
  }

  public dispose(): void {
    this.debugGroup.traverse((obj) => {
      if ((obj as THREE.LineSegments).isLineSegments) {
        (obj as THREE.LineSegments).geometry.dispose();
        const m = (obj as THREE.LineSegments).material as THREE.Material;
        m.dispose();
      }
    });
  }
}
