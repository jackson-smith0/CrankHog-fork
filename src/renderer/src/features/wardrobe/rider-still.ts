import * as THREE from 'three'
import { SKIN, type Look } from '@core/wardrobe'
import { disposeTree } from '../journeys/rider/dispose'
import { RiderRig } from '../journeys/rider/rider-rig'

// Stills of the 3D rider in a look: for the Wardrobe page's preview, and the
// wardrobe lab. One renderer, built on first use and kept until the page lets
// it go (releaseStills); one rig at a time, posed mid-stroke and photographed
// from the side, three-quarter front or behind (the chase camera's view on the
// road).

export type StillView = 'side' | 'three' | 'chase'

export interface Still {
  side: string
  three: string
  chase: string
}

const W = 600
const H = 450
const VIEWS: Record<StillView, { pos: [number, number, number]; target: [number, number, number] }> = {
  side: { pos: [-3.2, 1.15, 0.05], target: [0, 0.92, 0.05] },
  three: { pos: [-2.25, 1.45, 2.65], target: [0, 0.98, 0.05] },
  chase: { pos: [0.5, 1.8, -3.7], target: [0, 1.0, 0.1] },
}

interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
}

let stage: Stage | null = null
/** Stills are taken one at a time: each waits for the one before. */
let queue: Promise<unknown> = Promise.resolve()

function setUp(): Stage {
  if (stage) return stage
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(W, H)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#9cc7ec')
  scene.add(new THREE.HemisphereLight('#dfeeff', '#56603f', 2.1))
  const sun = new THREE.DirectionalLight('#fff4e0', 2.4)
  sun.position.set(-0.5, 1, 0.3)
  scene.add(sun)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: '#4a4d52', roughness: 0.9 }))
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)
  stage = { renderer, scene, camera: new THREE.PerspectiveCamera(30, W / H, 0.05, 100) }
  return stage
}

/** The rider in `look`, photographed from each of `views`, as JPEG data URLs. */
export function riderStills<V extends StillView>(look: Look, views: readonly V[]): Promise<Record<V, string>> {
  const next = queue.then(async () => {
    const { renderer, scene, camera } = setUp()
    const rig = await RiderRig.create({ jersey: look.jersey.base, shorts: look.pants.base, skin: SKIN, helmet: look.helmet.shell, frame: look.bike.colour }, look)
    try {
      scene.add(rig.root)
      // mid-stroke, with the near (left) pedal coming over the top
      for (let i = 0; i < 4; i++) rig.update(0.25, { cadence: 0, speedMps: 0, standing: false, grip: 'hoods', effort: 0.8 })
      Object.assign(rig as unknown as { crank: number; crankRate: number }, { crank: 0.9, crankRate: 0 })
      rig.update(0.001, { cadence: 0.0001, speedMps: 0, standing: false, grip: 'hoods', effort: 0.8 })
      const out = {} as Record<V, string>
      for (const v of views) {
        camera.position.set(...VIEWS[v].pos)
        camera.lookAt(...VIEWS[v].target)
        renderer.render(scene, camera)
        out[v] = renderer.domElement.toDataURL('image/jpeg', 0.88)
      }
      return out
    } finally {
      // out of the scene and off the GPU, even when a render fails
      rig.dispose()
    }
  })
  queue = next.catch(() => undefined)
  return next
}

/** Lets the renderer and its WebGL context go once the stills asked for so far are taken; the next still builds them again. */
export function releaseStills(): Promise<void> {
  const done = queue.then(() => {
    if (!stage) return
    const { renderer, scene } = stage
    stage = null
    disposeTree(scene)
    renderer.dispose()
    renderer.forceContextLoss()
  })
  queue = done.catch(() => undefined)
  return done
}

/** Stills from all three sides for many outfits, reporting as each lands (the lab). */
export async function renderStills(outfits: { key: string; look: Look }[], onStill: (all: Record<string, Still>) => void): Promise<void> {
  const all: Record<string, Still> = {}
  for (const { key, look } of outfits) {
    all[key] = await riderStills(look, ['side', 'three', 'chase'])
    onStill(all)
  }
}
