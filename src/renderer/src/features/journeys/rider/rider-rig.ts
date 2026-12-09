import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import riderUrl from './rider.glb?url'
import type { BikeLook, Look } from '@core/wardrobe'
import { disposeTree } from './dispose'
import { buildArmour } from './wardrobe/armour'
import { TUBE_SCALE, barCurve, buildChariot, buildWheel, dropsGrip, hasDrops } from './wardrobe/bikes'
import { buildHelmet } from './wardrobe/helmets'
import { paintLook } from './wardrobe/kit-paint'

// A rider on a road bike, in three.js, for the third-person view. The body is
// Quaternius' Universal Base Character (CC0), painted in a kit by bone; the
// bike is built here, around the rider, so it always fits. The rider wears
// their wardrobe (a look); a coach's plain kit is worn as a look too. The legs are
// solved every frame (two-bone IK) so the feet stay on pedals that turn at
// the rider's cadence. Rig space: metres, Y up, facing +Z, ground at y = 0.

/** Where the hands are on the bars. */
export type Grip = 'hoods' | 'drops' | 'tops'

/** What the rider is doing this frame, from the ride. */
export interface RiderMotion {
  /** rpm; null or 0 coasts (the pedals come level). */
  cadence: number | null
  speedMps: number
  /** Out of the saddle. */
  standing: boolean
  grip: Grip
  /** How hard, as a share of FTP: harder rides lower and rocks more. */
  effort: number
}

export interface Kit {
  jersey: string
  shorts: string
  skin: string
  helmet: string
  frame: string
  /** A patch on the jersey's back, like a race number: the coach's monogram in their colours. */
  badge?: { text: string; background: string; color: string }
}

/** How wide the back patch is, m. */
const BADGE_M = 0.17

/** The back patch's picture: a disc in the coach's colour, a light ring, and their initials. */
function badgeTexture({ text, background, color }: NonNullable<Kit['badge']>): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  g.beginPath()
  g.arc(64, 64, 60, 0, Math.PI * 2)
  g.fillStyle = '#f4f2ec'
  g.fill()
  g.beginPath()
  g.arc(64, 64, 52, 0, Math.PI * 2)
  g.fillStyle = background
  g.fill()
  g.fillStyle = color
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  // the app's display face if it's loaded, a condensed sans otherwise; two letters a little smaller than one
  g.font = `700 ${text.length > 1 ? 50 : 62}px Saira, "Arial Narrow", sans-serif`
  g.fillText(text, 64, 68)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

const CRANK = 0.1725
const WHEEL_R = 0.336
const BB = new THREE.Vector3(0, 0.27, 0)
const SEAT_ANGLE = (73.5 * Math.PI) / 180
const HEAD_ANGLE = (73 * Math.PI) / 180
const REAR_AXLE = new THREE.Vector3(0, WHEEL_R, -0.41)
/** Half the distance between the pedals, m. */
const Q_HALF = 0.11
/** Where the ankle sits over the pedal spindle at the bottom of the stroke (for the saddle height). */
const ANKLE_OVER_PEDAL = new THREE.Vector3(0, 0.075, -0.07)
/** The leg's reach at the bottom of the stroke, as a share of its length: a little bend left in the knee. */
const BOTTOM_REACH = 0.965
/** The foot from the ball (over the spindle) back to the ankle, held flat, m. */
const BALL_TO_ANKLE = new THREE.Vector3(0, 0.06, -0.115)
/**
 * Toes down through the stroke (ankling), degrees, at crank angle `a` from the
 * top: a little over the top, near flat pushing down, most coming back up.
 */
const ankleTilt = (a: number) => 14.5 - 5.5 * Math.cos(a) - 11 * Math.sin(a)
const TAU = Math.PI * 2

const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const deg = (d: number) => (d * Math.PI) / 180

let template: Promise<THREE.Object3D> | null = null
const loadTemplate = () => (template ??= new GLTFLoader().loadAsync(riderUrl).then((g) => g.scene))

/** A plain kit as a look: road helmet with a jersey stripe, plain jersey, bibs, the road bike. */
export function lookFromKit(kit: Kit): Look {
  return {
    helmet: { shape: 'road', shell: kit.helmet, trim: kit.jersey },
    jersey: { pattern: 'plain', base: kit.jersey, trim: [] },
    pants: { pattern: 'bibs', base: kit.shorts, trim: kit.shorts, socks: '#f1f1ee' },
    bike: { frame: 'road', colour: kit.frame, trim: kit.frame, wheels: 'spoked' },
  }
}

// ---- small helpers, all in the rig's own space (the rig root sits at identity while it is posed) ----

const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _pq = new THREE.Quaternion()

const at = (o: THREE.Object3D, out = new THREE.Vector3()) => o.getWorldPosition(out)

/** Turns a bone by a rotation given in rig space, about its own origin. */
function turn(bone: THREE.Object3D, r: THREE.Quaternion): void {
  bone.parent!.getWorldQuaternion(_pq)
  const local = _pq.clone().invert().multiply(r).multiply(_pq)
  bone.quaternion.premultiply(local)
  bone.updateMatrixWorld(true)
}

/** Turns a bone so its child lies toward `target`. */
function aim(bone: THREE.Object3D, child: THREE.Object3D, target: THREE.Vector3): void {
  const p = at(bone, _a)
  const from = at(child, _b).sub(p).normalize()
  const to = target.clone().sub(p).normalize()
  turn(bone, _q.setFromUnitVectors(from, to))
}

/** The middle joint of a two-bone limb reaching from `root` toward `target`, bent toward `hint`. */
function joint(root: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number, hint: THREE.Vector3): THREE.Vector3 {
  const d = target.clone().sub(root)
  const len = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, d.length()))
  const dir = d.normalize()
  const a = (l1 * l1 - l2 * l2 + len * len) / (2 * len)
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a))
  const bend = hint
    .clone()
    .sub(dir.clone().multiplyScalar(hint.dot(dir)))
    .normalize()
  return root.clone().addScaledVector(dir, a).addScaledVector(bend, h)
}

function tube(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, r2 = r): THREE.Mesh {
  const d = b.clone().sub(a)
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, d.length(), 12), mat)
  m.position.copy(a).addScaledVector(d, 0.5)
  m.quaternion.setFromUnitVectors(Y, d.normalize())
  return m
}

interface Leg {
  sx: number
  thigh: THREE.Bone
  calf: THREE.Bone
  foot: THREE.Bone
  ball: THREE.Bone
  l1: number
  l2: number
  pedal: THREE.Mesh
}

interface Arm {
  sx: number
  upper: THREE.Bone
  lower: THREE.Bone
  hand: THREE.Bone
  finger: THREE.Bone
  l1: number
  l2: number
  /** Where the hand rests on the hood, in the bike's own frame. */
  hood: THREE.Vector3
}

let blob: THREE.Texture | null = null
/** A soft round shadow, drawn once. */
function blobTexture(): THREE.Texture {
  if (blob) return blob
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32)
  grad.addColorStop(0, 'rgba(0,0,0,0.75)')
  grad.addColorStop(0.55, 'rgba(0,0,0,0.35)')
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  blob = new THREE.CanvasTexture(c)
  return blob
}

/** How the rider holds themself: seated, or out of the saddle (and everything between). */
const SEATED = { pelvis: 34, spine: [10, 8, 6], neck: -28, head: -27 }
const STANDING = { pelvis: 38, spine: [8, 6, 4], neck: -26, head: -27 }
/** Out of the saddle, the hips go up and forward over the pedals, m. */
const STAND_HIPS = new THREE.Vector3(0, 0.1, 0.17)
/** How far the bike rocks under a standing rider, and the hips sway with each stroke, degrees. */
const ROCK = 7
const SWAY_EASY = 1.1
const SWAY_HARD = 2.6
const SWAY_STANDING = 4
/** In the drops the back goes flatter; on the tops it comes up, degrees. */
const GRIP_LEAN: Record<Grip, number> = { hoods: 0, drops: 10, tops: -9 }
const GRIPS: Grip[] = ['hoods', 'drops', 'tops']
/** A glance to the side now and then: how far, for how long, and how often, s. */
const GLANCE_DEG = 24
const GLANCE_S = 1.7
const GLANCE_EVERY_S = [7, 15] as const

const Z = new THREE.Vector3(0, 0, 1)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** From the head bone (the top of the neck) to the middle of a worn cut-out head, m: up, and a touch forward. */
const FACE_FROM_HEAD = new THREE.Vector3(0, 0.19, 0.04)

export class RiderRig {
  /** Placed on the road by the layer: origin on the ground under the bottom bracket, facing +Z. */
  readonly root = new THREE.Group()
  private crank = 0
  /** How fast the cranks turn, rad/s, eased toward the cadence so a change doesn't jump. */
  private crankRate = 0
  /** 0 seated .. 1 out of the saddle, eased toward what the layer asks for. */
  private stand = 0
  private effort = 0.7
  /** How much of each grip the hands are in, easing from one to the next. */
  private grip: Record<Grip, number> = { hoods: 1, drops: 0, tops: 0 }
  private bar = new THREE.Vector3()
  /** The bike's frame, for its bars: on bullhorns (track, TT) there are no drops, so the hands stay on the hoods. */
  private frame: BikeLook['frame'] = 'road'
  private clock = 0
  private glanceAt = GLANCE_EVERY_S[0] + Math.random() * 6
  private glanceSide = 1
  private bike = new THREE.Group()
  private readonly cranks = new THREE.Group()
  private readonly wheels: THREE.Group[] = []
  private readonly legs: Leg[] = []
  private readonly arms: Arm[] = []
  private readonly rest = new Map<THREE.Bone, THREE.Quaternion>()
  private body!: THREE.Object3D
  private bones!: (n: string) => THREE.Bone
  private helmet: THREE.Object3D | null = null
  /** A cut-out head worn in place of the modelled one (see photo-head.ts), kept where the head is. */
  private face: THREE.Object3D | null = null
  private seatedHip = new THREE.Vector3()

  private constructor() {}

  /** Where the tyres touch the road, m along the bike from its origin (rear, then front): for setting it down on the ground. */
  get contacts(): [number, number] {
    return [this.wheels[0]?.position.z ?? REAR_AXLE.z, this.wheels[1]?.position.z ?? -REAR_AXLE.z]
  }

  /** A rider in `kit`, wearing `look` if given (the kit's colours then only give the skin and the back patch). */
  static async create(kit: Kit, look?: Look): Promise<RiderRig> {
    const wear = look ?? lookFromKit(kit)
    const rig = new RiderRig()
    const body = cloneSkinned(await loadTemplate())
    rig.body = body
    rig.root.add(body)
    let mesh: THREE.SkinnedMesh | null = null
    body.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh
    })
    if (!mesh) throw new Error('rider model has no skinned mesh')
    const skinned: THREE.SkinnedMesh = mesh
    paintLook(skinned, wear, kit.skin)
    rig.root.updateMatrixWorld(true)
    const bone = (n: string) => {
      const b = skinned.skeleton.bones.find((x) => x.name === n)
      if (!b) throw new Error(`rider model has no ${n}`)
      return b
    }
    rig.bones = bone
    for (const b of skinned.skeleton.bones) rig.rest.set(b, b.quaternion.clone())

    // the helmet, on the head bone while the body still stands as modelled
    const top = new THREE.Box3().setFromObject(skinned).max.y
    const head = bone('Head')
    const helmet = buildHelmet(wear.helmet)
    helmet.position.set(0, top - 0.098, at(head).z + 0.01)
    rig.root.add(helmet)
    head.attach(helmet)
    rig.helmet = helmet
    // armour that moves with a bone (greaves, shoulder plates), placed while the body still stands as modelled
    for (const piece of buildArmour(wear)) {
      rig.root.add(piece.mesh)
      bone(piece.bone).attach(piece.mesh)
    }

    // the back patch: on the upper back, a hair off the jersey, found from the body's own shape at that height
    if (kit.badge) {
      const spine = bone('spine_03')
      const centre = at(spine)
      const pos = skinned.geometry.getAttribute('position')
      const v = new THREE.Vector3()
      let back = Infinity
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(skinned.matrixWorld)
        if (Math.abs(v.x - centre.x) < 0.05 && Math.abs(v.y - centre.y) < 0.05) back = Math.min(back, v.z)
      }
      if (Number.isFinite(back)) {
        const patch = new THREE.Mesh(
          new THREE.PlaneGeometry(BADGE_M, BADGE_M),
          new THREE.MeshStandardMaterial({ map: badgeTexture(kit.badge), alphaTest: 0.5, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2 }),
        )
        // facing back (the rider faces +Z), a little below the shoulder blades
        patch.position.set(centre.x, centre.y - 0.02, back - 0.012)
        patch.rotation.y = Math.PI
        rig.root.add(patch)
        spine.attach(patch)
      }
    }

    // the rider's own measurements
    const len = (a: string, b: string) => at(bone(a)).distanceTo(at(bone(b)))
    const leg = len('thigh_l', 'calf_l') + len('calf_l', 'foot_l')
    const arm = len('upperarm_l', 'lowerarm_l') + len('lowerarm_l', 'hand_l')

    // the saddle goes where this leg reaches the bottom of the stroke, up the seat tube
    const up = new THREE.Vector3(0, Math.sin(SEAT_ANGLE), -Math.cos(SEAT_ANGLE))
    const a = new THREE.Vector3(0, -CRANK, 0).add(ANKLE_OVER_PEDAL)
    const ua = up.dot(a)
    const reach = BOTTOM_REACH * leg
    rig.seatedHip = BB.clone().addScaledVector(up, ua + Math.sqrt(ua * ua - a.lengthSq() + reach * reach))

    // seated, the hands fall a little ahead of and below the shoulders: the bars are built to meet them there
    rig.holdBody(0, 0)
    for (const s of ['l', 'r'] as const) {
      const sh = at(bone(`upperarm_${s}`))
      const sx = Math.sign(sh.x) || (s === 'l' ? 1 : -1)
      const hood = sh.clone().addScaledVector(new THREE.Vector3(0, -0.78, 0.63).normalize(), 0.93 * arm)
      hood.x = sx * 0.2
      rig.arms.push({
        sx,
        upper: bone(`upperarm_${s}`),
        lower: bone(`lowerarm_${s}`),
        hand: bone(`hand_${s}`),
        finger: bone(`middle_01_${s}`),
        l1: len(`upperarm_${s}`, `lowerarm_${s}`),
        l2: len(`lowerarm_${s}`, `hand_${s}`),
        hood,
      })
    }

    const parts = rig.buildBike(
      wear.bike,
      rig.seatedHip,
      rig.arms.map((a) => a.hood),
    )
    for (const s of ['l', 'r'] as const) {
      const thigh = bone(`thigh_${s}`)
      rig.legs.push({
        sx: Math.sign(at(thigh).x) || (s === 'l' ? 1 : -1),
        thigh,
        calf: bone(`calf_${s}`),
        foot: bone(`foot_${s}`),
        ball: bone(`ball_${s}`),
        l1: len(`thigh_${s}`, `calf_${s}`),
        l2: len(`calf_${s}`, `foot_${s}`),
        pedal: parts.pedals[rig.legs.length]!,
      })
    }
    rig.update(0, { cadence: 0, speedMps: 0, standing: false, grip: 'hoods', effort: 0.7 })
    return rig
  }

  /** The body from the waist up, leaning onto the bars, its hips at the saddle (or above the pedals, standing). */
  private holdBody(stand: number, sway: number, extra: { lean: number; nod: number; yaw: number } = { lean: 0, nod: 0, yaw: 0 }): void {
    const bone = this.bones
    for (const [b, q] of this.rest) b.quaternion.copy(q)
    this.body.position.set(0, 0, 0)
    this.root.updateMatrixWorld(true)
    const lean = (n: string, d: number) => turn(bone(n), _q.setFromAxisAngle(X, deg(d)))
    lean('pelvis', mix(SEATED.pelvis, STANDING.pelvis, stand) + extra.lean * 0.4)
    turn(bone('pelvis'), _q.setFromAxisAngle(Z, deg(sway)))
    for (let i = 0; i < 3; i++) lean(`spine_0${i + 1}`, mix(SEATED.spine[i]!, STANDING.spine[i]!, stand) + extra.lean * 0.2)
    // the shoulders and head stay steadier than the hips
    turn(bone('spine_03'), _q.setFromAxisAngle(Z, deg(-sway * 0.6)))
    // the lower the back, the further the neck tips up to keep the eyes on the road
    lean('neck_01', mix(SEATED.neck, STANDING.neck, stand) - extra.lean * 0.55)
    turn(bone('neck_01'), _q.setFromAxisAngle(Z, deg(-sway * 0.3)))
    lean('Head', mix(SEATED.head, STANDING.head, stand) - extra.lean * 0.35 + extra.nod)
    if (extra.yaw) turn(bone('Head'), _q.setFromAxisAngle(Y, deg(extra.yaw)))
    const hips = at(bone('thigh_l'))
      .add(at(bone('thigh_r')))
      .multiplyScalar(0.5)
    const want = this.seatedHip.clone().addScaledVector(STAND_HIPS, stand)
    this.body.position.add(want.sub(hips))
    this.root.updateMatrixWorld(true)
  }

  private buildBike(look: BikeLook, hip: THREE.Vector3, hoods: THREE.Vector3[]): { pedals: THREE.Mesh[] } {
    const k = TUBE_SCALE[look.frame]
    const frame = new THREE.MeshStandardMaterial({
      color: look.colour,
      roughness: 0.3,
      metalness: 0.25,
    })
    const black = new THREE.MeshStandardMaterial({
      color: '#141518',
      roughness: 0.8,
    })
    const rim = new THREE.MeshStandardMaterial({
      color: '#25272c',
      roughness: 0.45,
      metalness: 0.3,
    })
    const metal = new THREE.MeshStandardMaterial({
      color: '#b9bcc2',
      roughness: 0.3,
      metalness: 0.8,
    })
    const bike = new THREE.Group()
    const add = (...o: THREE.Object3D[]) => bike.add(...o)

    // the front end, worked back from the hoods
    const hoodZ = (hoods[0]!.z + hoods[1]!.z) / 2
    const hoodY = (hoods[0]!.y + hoods[1]!.y) / 2
    const bar = new THREE.Vector3(0, hoodY - 0.01, hoodZ - 0.085)
    const htTop = bar.clone().add(new THREE.Vector3(0, -0.035, -0.1))
    const steer = new THREE.Vector3(0, -Math.sin(HEAD_ANGLE), Math.cos(HEAD_ANGLE))
    const htBot = htTop.clone().addScaledVector(steer, 0.15)
    const front = htTop
      .clone()
      .addScaledVector(steer, (htTop.y - WHEEL_R) / Math.sin(HEAD_ANGLE))
      .add(new THREE.Vector3(0, 0, 0.045))
    const seatDir = new THREE.Vector3(0, Math.sin(SEAT_ANGLE), -Math.cos(SEAT_ANGLE))
    const stTop = BB.clone().addScaledVector(seatDir, Math.min(0.52, hip.distanceTo(BB) - 0.2))
    // the sit bones are behind and below the hip joints
    const saddle = hip.clone().add(new THREE.Vector3(0, -0.1, -0.065))
    this.bar = bar.clone()

    add(
      tube(BB, stTop, 0.016 * k, frame),
      tube(stTop, htTop.clone().addScaledVector(steer, 0.025), 0.015 * k, frame),
      tube(BB, htBot, 0.021 * k, frame, 0.019 * k),
      tube(htTop.clone().addScaledVector(steer, -0.01), htBot.clone().addScaledVector(steer, 0.01), 0.022 * Math.max(1, k), frame),
      tube(stTop, saddle.clone().add(new THREE.Vector3(0, -0.02, 0)), 0.0135, black),
    )
    for (const sx of [-1, 1]) {
      const rear = REAR_AXLE.clone().setX(sx * 0.065)
      add(tube(BB.clone().setX(sx * 0.04), rear, 0.01 * k, frame))
      add(
        tube(
          stTop
            .clone()
            .addScaledVector(seatDir, -0.03)
            .setX(sx * 0.025),
          rear,
          0.008 * k,
          frame,
        ),
      )
      add(tube(htBot.clone().setX(sx * 0.035), front.clone().setX(sx * 0.05), 0.011 * k, frame, 0.016 * k))
    }
    // a steel frame's lugs, and the decal down an aero or TT frame's down tube
    if (look.frame === 'steel') {
      const lug = new THREE.MeshStandardMaterial({ color: look.trim, roughness: 0.2, metalness: 0.9 })
      for (const p of [BB, stTop, htTop.clone().addScaledVector(steer, 0.01), htBot]) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 8), lug)
        m.position.copy(p)
        add(m)
      }
    }
    if (look.frame === 'aero' || look.frame === 'tt') {
      const decal = tube(BB.clone().lerp(htBot, 0.25), BB.clone().lerp(htBot, 0.75), 0.021 * k + 0.001, new THREE.MeshStandardMaterial({ color: look.trim, roughness: 0.4 }))
      decal.scale.set(0.35, 1, 1.02)
      add(decal)
    }
    // saddle, stem, bars (drops, bullhorns, or bullhorns with TT extensions) and hoods
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.035, 0.27), black)
    seat.position.copy(saddle).add(new THREE.Vector3(0, -0.005, 0.025))
    add(seat, tube(htTop, bar, 0.016, black))
    add(tube(bar.clone().setX(-0.2), bar.clone().setX(0.2), 0.012, black))
    const drops = hasDrops(look.frame)
    this.frame = look.frame
    for (const sx of [-1, 1]) {
      const path = new THREE.CatmullRomCurve3(barCurve(look.frame, sx, bar))
      add(new THREE.Mesh(new THREE.TubeGeometry(path, 24, 0.012, 8), black))
      if (drops) {
        const hood = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.07), black)
        hood.position.set(sx * 0.2, bar.y + 0.02, bar.z + 0.075)
        add(hood)
      }
      if (look.frame === 'tt') {
        add(tube(new THREE.Vector3(sx * 0.06, bar.y + 0.04, bar.z - 0.02), new THREE.Vector3(sx * 0.06, bar.y + 0.06, bar.z + 0.3), 0.011, black))
        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.1), black)
        pad.position.set(sx * 0.07, bar.y + 0.06, bar.z + 0.02)
        add(pad)
      }
    }

    // wheels
    for (const axle of [REAR_AXLE, front]) {
      const w = buildWheel(look, axle === REAR_AXLE, WHEEL_R, { black, rim, metal })
      w.position.copy(axle)
      add(w)
      this.wheels.push(w)
    }
    if (look.frame === 'chariot') add(buildChariot(look, REAR_AXLE, WHEEL_R, bar))

    // the crankset turns as one; the pedals are placed each frame
    this.cranks.position.copy(BB)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.006, 6, 40), metal)
    ring.rotation.y = Math.PI / 2
    ring.position.x = -0.075
    this.cranks.add(ring)
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.014, CRANK, 0.026), black)
      arm.position.x = sx * 0.09
      arm.position.y = sx < 0 ? CRANK / 2 : -CRANK / 2
      this.cranks.add(arm)
    }
    add(this.cranks)
    const pedals = [0, 1].map(() => new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.014, 0.065), black))
    add(...pedals)

    // a soft shadow to sit it on the road; it stays flat when the bike rocks
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: blobTexture(),
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    )
    shadow.rotation.x = -Math.PI / 2
    shadow.scale.set(0.75, 1.75, 1)
    shadow.position.set(0, 0.03, (REAR_AXLE.z + front.z) / 2)
    this.root.add(shadow)

    this.bike = bike
    this.root.add(bike)
    return { pedals }
  }

  /** Where a hand goes on the bars in each grip, in the bike's frame. */
  private gripAt(sx: number, g: Grip, hood: THREE.Vector3): THREE.Vector3 {
    const b = this.bar
    if (g === 'drops') return dropsGrip(this.frame, sx, b) ?? hood.clone()
    if (g === 'tops') return new THREE.Vector3(sx * 0.11, b.y + 0.014, b.z + 0.005)
    return hood.clone()
  }

  /**
   * Wears `face` instead of the modelled head and the helmet: the head is shrunk away into the neck, and the face
   * kept where it was, a little up and forward so the cut-out's chin sits at the collar.
   */
  wearHead(face: THREE.Object3D): void {
    if (this.helmet) this.helmet.visible = false
    this.bones('Head').scale.setScalar(0.01)
    this.face = face
    this.root.add(face)
  }

  /** Frees what the rig put on the GPU (its painted body, bike, helmet and shadow), and takes it out of the scene. A worn head is its owner's to free. */
  dispose(): void {
    this.root.removeFromParent()
    disposeTree(this.root, this.face ? [this.face] : [])
  }

  /** Just over the top of the head (the helmet, or a worn cut-out), in the scene: where a name tag goes. */
  overHead(out: THREE.Vector3): THREE.Vector3 {
    this.bones('Head').getWorldPosition(out)
    out.y += this.face ? 0.42 : 0.3
    return out
  }

  /** Moves things on by `dt` seconds. */
  update(dt: number, m: RiderMotion): void {
    this.clock += dt
    const ease = (rate: number) => Math.min(1, dt * rate)

    // the cranks ease to the cadence; coasting, they slow and stop with the pedals level
    const want = m.cadence && m.cadence > 0 ? (m.cadence / 60) * TAU : 0
    this.crankRate += (want - this.crankRate) * ease(3)
    if (want === 0 && this.crankRate < 0.8) {
      const level = this.crank < Math.PI ? Math.PI / 2 : (3 * Math.PI) / 2
      this.crank += (level - this.crank) * ease(2.5)
    } else this.crank = (this.crank + this.crankRate * dt) % TAU
    this.stand += ((m.standing ? 1 : 0) - this.stand) * ease(2.5)
    this.effort += (Math.min(1.8, Math.max(0, m.effort)) - this.effort) * ease(1)
    const grip: Grip = this.stand > 0.5 || (m.grip === 'drops' && !hasDrops(this.frame)) ? 'hoods' : m.grip
    let total = 0
    for (const g of GRIPS) total += this.grip[g] += ((g === grip ? 1 : 0) - this.grip[g]) * ease(2.2)
    for (const g of GRIPS) this.grip[g] /= total
    for (const w of this.wheels) w.rotation.x = (w.rotation.x + (m.speedMps / WHEEL_R) * dt) % TAU
    this.cranks.rotation.x = this.crank

    // a little life: breathing, a nod with each stroke, a look to the side now and then
    const hard = Math.min(1, this.effort / 1.4)
    const breath = Math.sin(this.clock * TAU * (0.2 + 0.25 * hard)) * (0.5 + 1.2 * hard)
    const nod = Math.sin(2 * this.crank) * (0.3 + 0.7 * hard) * (this.crankRate > 1 ? 1 : 0)
    if (this.clock > this.glanceAt + GLANCE_S) {
      this.glanceAt = this.clock + GLANCE_EVERY_S[0] + Math.random() * (GLANCE_EVERY_S[1] - GLANCE_EVERY_S[0])
      this.glanceSide = Math.random() < 0.5 ? -1 : 1
    }
    const g = (this.clock - this.glanceAt) / GLANCE_S
    const yaw = g > 0 && g < 1 ? this.glanceSide * GLANCE_DEG * Math.sin(Math.PI * g) ** 2 * (1 - hard * 0.7) : 0
    let gripLean = 0
    for (const k of GRIPS) gripLean += GRIP_LEAN[k] * this.grip[k]

    // pose with the rig at the origin, then put it back where the layer had it
    const p = this.root.position.clone()
    const q = this.root.quaternion.clone()
    this.root.position.set(0, 0, 0)
    this.root.quaternion.identity()

    // pushing down on the right pedal (the first half-turn) rocks the bike to the left, and the hips go with the stroke
    const push = Math.sin(this.crank) * Math.min(1, this.crankRate / 3)
    this.bike.quaternion.setFromAxisAngle(Z, deg(-push * ROCK * this.stand))
    this.holdBody(this.stand, push * mix(mix(SWAY_EASY, SWAY_HARD, hard), SWAY_STANDING, this.stand), { lean: gripLean + hard * 4 + breath * 0.4, nod, yaw })
    const onBike = (v: THREE.Vector3) => v.clone().applyQuaternion(this.bike.quaternion)

    for (const a of this.arms) {
      const sh = at(a.upper)
      const target = new THREE.Vector3()
      for (const k of GRIPS) target.addScaledVector(this.gripAt(a.sx, k, a.hood), this.grip[k])
      const hand = onBike(target)
      // elbows out on the tops, tucked and bent in the drops
      const hint = new THREE.Vector3(a.sx * mix(0.7, 0.45, this.grip.drops) + a.sx * 0.3 * this.grip.tops, -0.4, -0.35 - 0.3 * this.grip.drops)
      const elbow = joint(sh, hand, a.l1, a.l2, onBike(hint))
      aim(a.upper, a.lower, elbow)
      aim(a.lower, a.hand, hand)
      aim(a.hand, a.finger, hand.clone().add(onBike(new THREE.Vector3(0, -0.02 - 0.05 * this.grip.drops, 0.1))))
    }
    for (const s of this.legs) {
      // the right foot (the chainring side, -X) leads; the left is half a turn behind
      const angle = this.crank + (s.sx < 0 ? 0 : Math.PI)
      const pedal = BB.clone().add(new THREE.Vector3(s.sx * Q_HALF, CRANK * Math.cos(angle), CRANK * Math.sin(angle)))
      const tilt = deg(ankleTilt(angle))
      s.pedal.position.copy(pedal)
      s.pedal.rotation.x = tilt
      const x = s.sx * Q_HALF * 0.85
      const ball = pedal
        .clone()
        .setX(x)
        .add(new THREE.Vector3(0, 0.02, 0))
      const ankle = onBike(ball.clone().add(BALL_TO_ANKLE.clone().applyAxisAngle(X, tilt)))
      const knee = joint(at(s.thigh), ankle, s.l1, s.l2, onBike(new THREE.Vector3(s.sx * 0.08, 0.1, 1)))
      aim(s.thigh, s.calf, knee)
      aim(s.calf, s.foot, ankle)
      aim(s.foot, s.ball, onBike(ball))
    }
    this.root.position.copy(p)
    this.root.quaternion.copy(q)
    this.root.updateMatrixWorld(true)
    if (this.face) this.root.worldToLocal(this.bones('Head').getWorldPosition(this.face.position)).add(FACE_FROM_HEAD)
  }
}
