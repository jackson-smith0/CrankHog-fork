import * as THREE from 'three'
import { coachTalkStore } from '../../../coach/talk'
import type { ToonHead } from '../../../coach/toon/heads'
import { headForLine, ToonMotion } from '../../../coach/toon/motion'

// A coach with a photo head (the caricatures of real people, the goose, the
// chimp) wears it in the 3D view too: the same cut-out as in the ride screen's
// banner, a size up from life so it reads from behind the riders, always
// turned to the camera, and talking: the jaw drops in time with their lines,
// and each line brings the next photo of them, as it does in the banner.

/** How tall the cut-out is, m: a caricature's head, half again a real one. */
const HEAD_M = 0.44
/** How far the jaw slides down with the mouth wide open, as a share of the head (as in CoachToon). */
const JAW_DROP = 0.06
/** CoachToon's head is drawn this many units tall: its bob and lift are in those. */
const TOON_HEAD = 92
/** A line counts as being said for this long after it came, ms (as long as the coach's speech bubble). */
const LINE_MS = 9_000

const loader = new THREE.TextureLoader()
const textures = new Map<string, THREE.Texture>()
const texture = (url: string) => {
  let t = textures.get(url)
  if (!t) {
    t = loader.load(url)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    textures.set(url, t)
  }
  return t
}

export class PhotoHead {
  /** Where the modelled head was, turned to face the camera. */
  readonly root = new THREE.Group()
  /** The head's own bob, tilt and pop, in the picture's plane. */
  private readonly pivot = new THREE.Group()
  private readonly head: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private readonly jaw: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private readonly motion = new ToonMotion({ enter: false })
  private shown = -1
  private words = 0

  constructor(
    private readonly personaId: string,
    private readonly heads: readonly ToonHead[],
  ) {
    const plane = new THREE.PlaneGeometry(1, 1)
    // unlit: the photo as it was taken, not shaded like the bodies
    const material = () => new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.05, side: THREE.DoubleSide })
    this.head = new THREE.Mesh(plane, material())
    this.jaw = new THREE.Mesh(plane, material())
    // a hair nearer the camera than the head, so the two never fight over the same depth
    this.jaw.position.z = 0.003
    this.jaw.renderOrder = 1
    this.pivot.add(this.head, this.jaw)
    this.root.add(this.pivot)
    for (const h of heads) {
      texture(h.head)
      texture(h.jaw)
    }
    this.show(headForLine(personaId, null, heads.length))
  }

  private show(i: number): void {
    const h = this.heads[i]
    if (!h || i === this.shown) return
    this.shown = i
    this.head.material.map = texture(h.head)
    this.jaw.material.map = texture(h.jaw)
    this.head.material.needsUpdate = true
    this.jaw.material.needsUpdate = true
  }

  /** Once a frame: listens for the coach's lines, moves the jaw, and turns to `eye` (where the camera is in the scene). */
  update(now: number, cadence: number | null, eye: THREE.Vector3): void {
    const talk = coachTalkStore.getState()
    const line = talk.line
    if (line && line.personaId === this.personaId && Date.now() - line.at < LINE_MS) {
      this.motion.lineFor(line.id, now, line.text)
      this.show(headForLine(this.personaId, line.id, this.heads.length))
      this.motion.speaking(talk.speaking, now)
      if (talk.words !== this.words) this.motion.word(now)
    }
    this.words = talk.words
    const pose = this.motion.frame(now, cadence)
    this.pivot.scale.setScalar(HEAD_M * pose.headScale)
    // CoachToon's y runs down the page and its turns clockwise; here y is up and turns run the other way
    this.pivot.position.y = (-pose.headLift / TOON_HEAD) * HEAD_M
    this.pivot.rotation.z = (-pose.headRot * Math.PI) / 180
    this.jaw.position.y = -pose.jaw * JAW_DROP
    this.root.lookAt(eye)
  }

  dispose(): void {
    this.head.material.dispose()
    this.jaw.material.dispose()
    this.head.geometry.dispose()
    // the photos stay loaded for the next ride, which uploads them again
    for (const h of this.heads) {
      texture(h.head).dispose()
      texture(h.jaw).dispose()
    }
  }
}
