import * as THREE from 'three';

interface Joint { bone: THREE.Object3D; /** direction to the next joint at rest, in the space of the bone */ dir: THREE.Vector3; len: number; p: THREE.Vector3; was: THREE.Vector3 }
interface Chain { root: THREE.Object3D; joints: Joint[]; stiff: number; /** capsules it cannot enter */ solid: Capsule[] }
interface Capsule { a: THREE.Object3D; b: THREE.Object3D; r: number }

const STEP = 1 / 60, FALL = -7;
/** how firmly each kind keeps its shape */
const STIFF: Record<string, number> = { Hair: 0.1, Skirt: 0.07, Sleeve: 0.035 };

/** Hair and cloth that hang from a hero. Every chain of bones ends in a `bone_<Name>Tip`; the clips leave them alone. */
export class Sway {
  private chains: Chain[] = [];
  private left = 0;
  private at = new THREE.Vector3();
  private fresh = true;

  constructor(private root: THREE.Object3D) {
    const bone = (n: string) => root.getObjectByName(`bone_${n}`), limb = (a: string, b: string, r: number): Capsule[] => { const [p, q] = [bone(a), bone(b)]; return p && q ? [{ a: p, b: q, r }] : []; };
    const tips: THREE.Object3D[] = []; root.traverse((o) => { if (/^bone_\w+Tip$/.test(o.name)) tips.push(o); });
    if (!tips.length) return;
    const trunk = limb('Hips', 'Neck', 0.125), legs = ['Left', 'Right'].flatMap((s) => [...limb(`${s}LegUpper`, `${s}Leg`, 0.088), ...limb(`${s}Leg`, `${s}Ankle`, 0.066)]);
    for (const tip of tips) {
      const [, name, kind] = /^bone_((Hair|Skirt|Sleeve)\w*)Tip$/.exec(tip.name) ?? []; if (!name) continue;
      const line: THREE.Object3D[] = [tip];
      while (line[0].parent?.name.startsWith(`bone_${name}`)) line.unshift(line[0].parent);
      this.chains.push({
        root: line[0].parent!, stiff: STIFF[kind], solid: kind === 'Skirt' ? legs : kind === 'Hair' ? trunk : [...trunk, ...legs],
        joints: line.slice(0, -1).map((b, i) => ({ bone: b, dir: line[i + 1].position.clone().normalize(), len: line[i + 1].position.length(), p: new THREE.Vector3(), was: new THREE.Vector3() })),
      });
    }
  }

  /** after the clips have been applied */
  update(dt: number) {
    if (!this.chains.length) return;
    this.root.updateWorldMatrix(true, true);
    const now = _o.setFromMatrixPosition(this.root.matrixWorld), jump = this.fresh || now.distanceToSquared(this.at) > 9;
    // most of the travel is carried along, the rest streams behind
    const shift = _s.subVectors(now, this.at).multiplyScalar(0.72); this.at.copy(now);
    if (jump) { this.fresh = false; this.settle(); return; }
    for (const { joints } of this.chains) for (const j of joints) { j.p.add(shift); j.was.add(shift); }
    this.left = Math.min(this.left + dt, STEP * 4);
    while (this.left >= STEP) { this.left -= STEP; for (const c of this.chains) this.step(c, now.y); }
    for (const c of this.chains) this.turn(c);
  }

  /** shape at rest for where the body is now */
  private settle() { for (const { joints } of this.chains) for (const j of joints) { j.bone.quaternion.identity(); j.bone.updateWorldMatrix(false, false); j.p.copy(j.dir).multiplyScalar(j.len).applyMatrix4(j.bone.matrixWorld); j.was.copy(j.p); } }

  private step({ root, joints, stiff, solid }: Chain, floor: number) {
    root.getWorldQuaternion(_q); _a.copy(joints[0].bone.position).applyMatrix4(root.matrixWorld);
    joints.forEach((j, i) => {
      _v.subVectors(j.p, j.was).multiplyScalar(0.93); j.was.copy(j.p); j.p.add(_v); j.p.y += FALL * STEP * STEP;
      j.p.lerp(_w.copy(j.dir).applyQuaternion(_q).multiplyScalar(j.len).add(_a), stiff / (1 + i * 0.5));
      for (let n = 0; n < 2; n++) {
        for (const { a, b, r } of solid) {
          _b.setFromMatrixPosition(a.matrixWorld); _c.setFromMatrixPosition(b.matrixWorld).sub(_b); const t = THREE.MathUtils.clamp(_w.subVectors(j.p, _b).dot(_c) / _c.lengthSq(), 0, 1), d = _w.addScaledVector(_c, -t).length();
          if (d < r) j.p.addScaledVector(_w, r / Math.max(d, 1e-4) - 1);
        }
        j.p.y = Math.max(j.p.y, floor + 0.03); j.p.sub(_a).setLength(j.len).add(_a);
      }
      _q.premultiply(_r.setFromUnitVectors(_w.copy(j.dir).applyQuaternion(_q), _v.subVectors(j.p, _a).normalize())); _a.copy(j.p);
    });
  }

  private turn({ root, joints }: Chain) {
    root.getWorldQuaternion(_q); _a.copy(joints[0].bone.position).applyMatrix4(root.matrixWorld);
    for (const j of joints) {
      _r.setFromUnitVectors(_w.copy(j.dir).applyQuaternion(_q), _v.subVectors(j.p, _a).normalize());
      const parent = _p.copy(_q).invert(); _q.premultiply(_r); j.bone.quaternion.copy(parent.multiply(_q)); _a.addScaledVector(_v, j.len);
    }
  }
}
const _o = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _p = new THREE.Quaternion();
