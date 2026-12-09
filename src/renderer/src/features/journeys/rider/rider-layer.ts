import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MercatorCoordinate, type CustomLayerInterface, type Map as MapLibre, type MapSourceDataEvent } from 'maplibre-gl'
import type { RoutePoint } from '@core/routes/model'
import { bridgeAt, type Bridge } from '@core/journeys/course'
import { headingAt, pointAt } from '@core/journeys/map'
import type { Look } from '@core/wardrobe'
import { buildBridge, suspended, towersFrom, type BridgeRoad, type BuiltBridge, type Tower } from './bridges'
import { buildingMaterials, buildTown, FACADES, footprintsIn, nearBuildings, type Footprint } from './buildings'
import { disposeTree } from './dispose'
import { RoadClearance } from './clearance'
import { featuresNear } from './features'
import { FAR_GROUND, FAR_WATER, GroundDetail, NEAR_GROUND, NEAR_WATER, type Cover, type CoverPolygon, type GroundSource, type LonLat } from './ground'
import { naturalHeight } from '../terrain'
import { PhotoHead } from './photo-head'
import { RiderRig, type Grip, type Kit } from './rider-rig'
import type { ToonHead } from '../../../coach/toon/heads'

// The riders on the 3D map: a MapLibre custom layer that draws a three.js
// scene into the map's own WebGL context and depth buffer, so the terrain
// hides them behind a hill. Everything is placed in metres around an anchor
// near the rider (x east, y up, z south), moved on when the rider gets far
// from it, so the numbers stay small and the picture doesn't shimmer.

/** Where someone is on the road this frame. */
export interface Placed {
  lon: number
  lat: number
  /** Metres, as the 3D map draws the ground there (exaggeration included). */
  ele: number
  /** Compass bearing they face, degrees. */
  heading: number
  /** Road grade, %, as drawn (exaggeration included). */
  gradePct: number
  speedMps: number
  cadence: number | null
  /** Out of the saddle: a hard effort, or a steep climb at a low cadence. */
  standing: boolean
  grip: Grip
  /** How hard, as a share of FTP. */
  effort: number
  /** Leaning into a bend, degrees (positive: to the right). */
  lean: number
  /** On a bridge's deck: set down at `ele` on its slope, not on the map's ground (the water or the valley under it). */
  deck?: boolean
}

/** The journey's bridges, which the layer builds (bridges.ts). */
export interface RiderLayerRoad {
  bridges: readonly Bridge[]
  /** A bridge's deck height at `m` along the road, m, as the map's terrain draws heights (exaggeration included). */
  deckAt: (m: number) => number
  /** The colour of the road's grade at `m`, as the map paints the stripes down its edges. */
  stripeAt: (m: number) => string
}

export interface RiderLayerFrame {
  rider: Placed
  coach: Placed | null
  /** Where the rider is along the course, m, and which way they're going: the scenery is laid along the road from here. */
  atM: number
  dir: 1 | -1
}

const M_PER_DEG = 111_319.49
/** Half the drawn road with its verge (TileMap draws it 5 m wide, plus a little either side), m. */
const ROAD_HALF_M = 3.1
/** How far back from the verge a building has to stand, m: a wall nearer than that is in the way. */
const BUILDING_SET_BACK_M = 1
/** How soon trees and buildings are tried again when some of their ground (or tiles) hadn't loaded, ms. */
const RETRY_MS = 3_000
/** How far trees are kept from a building's box, m: about a crown's width. */
const TREE_CLEAR_M = 4
/** After a map tile arrives, how long before the buildings are counted again (so a burst of tiles is one count), ms. */
const TOWN_CHECK_MS = 1_000
/** How many of the heights the trees and buildings were set at are kept, to see whether the ground has since moved. */
const HEIGHT_SAMPLES = 48
/** How far the ground may have moved under them before they're set down again, m. */
const HEIGHT_DRIFT_M = 0.5
const REBASE_M = 600
const TREES_EVERY_M = 250
/** Bridges are built from this far behind the rider to this far ahead, m. */
const BRIDGES_BEHIND_M = 1500
const BRIDGES_AHEAD_M = 3000
/** The map's shapes within this of a suspension bridge's road are its towers and the like, m: they're built here instead (bridges.ts). */
const TOWER_REACH_M = 30
const ID = 'ch-riders'

const UP = new THREE.Vector3(0, 1, 0)

/** OpenMapTiles land cover classes, as the ground detail draws them (anything else gets a fine grain). */
const COVER: Record<string, Cover> = { grass: 'grass', farmland: 'grass', wetland: 'grass', rock: 'rock', sand: 'rock', wood: 'wood' }

/** A wood from the land cover: its outline (and holes), and the box around it for a quick first check. */
interface Woods {
  bbox: [number, number, number, number]
  rings: number[][][]
}

function bboxOf(ring: number[][]): [number, number, number, number] {
  let w = Infinity
  let s = Infinity
  let e = -Infinity
  let n = -Infinity
  for (const [x = 0, y = 0] of ring) {
    w = Math.min(w, x)
    e = Math.max(e, x)
    s = Math.min(s, y)
    n = Math.max(n, y)
  }
  return [w, s, e, n]
}

/** Whether a point is inside a polygon (its first ring) and not in one of its holes (the rest). */
function inside(x: number, y: number, rings: number[][][]): boolean {
  let hit = false
  rings.forEach((ring, r) => {
    let c = false
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi = 0, yi = 0] = ring[i]!
      const [xj = 0, yj = 0] = ring[j]!
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
    }
    if (r === 0) hit = c
    else if (c) hit = false
  })
  return hit
}

/** A spruce, one unit tall from its base: three cones, each narrower, stacked. */
function spruceGeometry(): THREE.BufferGeometry {
  const tiers = [
    [1, 0.5, 0.25],
    [0.76, 0.46, 0.52],
    [0.5, 0.4, 0.78],
  ].map(([r, h, y]) => new THREE.ConeGeometry(r, h, 8).translate(0, y!, 0))
  return mergeGeometries(tiers)!
}

/** A broadleaf crown: a ball with its surface pushed in and out so it doesn't look turned on a lathe. */
function broadleafGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(p.getX(i) * 97 + p.getY(i) * 57 + p.getZ(i) * 31)
    const f = 0.85 + hash(k) * 0.3
    p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f)
  }
  g.computeVertexNormals()
  return g
}

/**
 * MapLibre answers 0 for the height of ground whose terrain hasn't loaded yet,
 * so a 0 means "not yet", unless the rider is down near sea level anyway
 * (Amsterdam, Zandvoort, the coasts), where it's a real height.
 */
const nearSeaLevel = (f: RiderLayerFrame) => Math.abs(f.rider.ele) < 40

/** A deterministic 0..1 from an integer, so the same stretch of road always grows the same trees. */
const hash = (n: number) => {
  const s = Math.sin(n * 12.9898) * 43758.5453
  return s - Math.floor(s)
}

export function riderLayer(
  points: readonly RoutePoint[],
  /** The rider's and coach's kits; the rider wears `look` (their wardrobe) when given. */
  kits: { rider: Kit; coach: Kit; look?: Look },
  /** The coach's photo heads, for the coaches drawn from photos; the others ride in their kit's colours. */
  coachHeads: { personaId: string; heads: readonly ToonHead[] } | null = null,
  journey: RiderLayerRoad = { bridges: [], deckAt: () => 0, stripeAt: () => '#8d887c' },
) {
  let map: MapLibre | null = null
  let renderer: THREE.WebGLRenderer | null = null
  const scene = new THREE.Scene()
  // the ground detail goes down first, on its own: riders, trees and buildings then draw over it, so the way it's
  // pulled toward the camera to stay clear of the terrain never lets it tint them
  const groundScene = new THREE.Scene()
  const eye = new THREE.Vector4()
  const camera = new THREE.Camera()
  let frame: RiderLayerFrame | null = null
  let anchor: { lon: number; lat: number; ele: number } | null = null
  // where the scene's origin was when the trees and the buildings were last built: the origin moves on with the
  // rider every 600 m, and a pass can stop short (the map's tiles not in yet), so each is drawn from its own
  // where the coach's name tag goes on the screen, px from the map's top left; null while they're not in the picture
  let coachTag: { x: number; y: number } | null = null
  const tagAt = new THREE.Vector3()
  const tagClip = new THREE.Vector4()
  let treesFrom: { lon: number; lat: number; ele: number } | null = null
  let townFrom: { lon: number; lat: number; ele: number } | null = null
  let rider: RiderRig | null = null
  let coach: RiderRig | null = null
  let last = performance.now()
  let treesAtM = -Infinity
  let treesAgainAt = Infinity
  // how many buildings the town was last built from, and when to see whether newly arrived map tiles hold more
  let townCount = 0
  let townCheckAt = Infinity
  // a few of the heights the scenery stands at, and when to compare them with the ground as the map now has it. The
  // map's elevation comes in coarse first, and coarse tiles measure the tops of woods and towns (several metres up
  // in a park or a town centre): scenery set on them floats once the finer tiles come and the ground drops
  let heightSamples: { lon: number; lat: number; ele: number }[] = []
  let heightsSeen = 0
  let groundCheckAt = Infinity
  const noteHeight = (lon: number, lat: number, ele: number) => {
    // a reservoir sample: an even spread over every height used, however many there were
    heightsSeen++
    if (heightSamples.length < HEIGHT_SAMPLES) heightSamples.push({ lon, lat, ele })
    else {
      const i = Math.floor(Math.random() * heightsSeen)
      if (i < HEIGHT_SAMPLES) heightSamples[i] = { lon, lat, ele }
    }
  }

  scene.add(new THREE.HemisphereLight('#dfeeff', '#56603f', 2.1))
  const sun = new THREE.DirectionalLight('#fff4e0', 2.4)
  sun.position.set(-0.5, 1, 0.3)
  scene.add(sun)

  // the scenery: trees where the map has woods, instanced. Spruces (three stacked cones) up in the
  // mountains, broadleaves (a lumpy ball) lower down, each in its own green
  const MAX_TREES = 900
  const leaves = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, flatShading: true })
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.22, 1, 6), new THREE.MeshStandardMaterial({ color: '#4e3b2a', roughness: 0.95 }), MAX_TREES)
  const spruces = new THREE.InstancedMesh(spruceGeometry(), leaves, MAX_TREES)
  const broadleaves = new THREE.InstancedMesh(broadleafGeometry(), leaves, MAX_TREES)
  for (const m of [trunks, spruces, broadleaves]) {
    m.count = 0
    m.frustumCulled = false
  }
  scene.add(trunks, spruces, broadleaves)

  // the buildings along the road, walls and roofs (see buildings.ts)
  const town = buildingMaterials()
  const townWalls = FACADES.map((f) => ({ facade: f, mesh: new THREE.Mesh(new THREE.BufferGeometry(), town.walls[f]) }))
  const townRoofs = new THREE.Mesh(new THREE.BufferGeometry(), town.roofs)
  for (const m of [...townWalls.map((w) => w.mesh), townRoofs]) {
    m.frustumCulled = false
    scene.add(m)
  }

  // the bridges near the rider (bridges.ts), and along each suspension bridge the strip where the map's own shapes (its
  // towers, which the map has as buildings) are left out for the towers built with it
  const bridgeGroup = new THREE.Group()
  scene.add(bridgeGroup)
  let bridgesBuilt: BuiltBridge[] = []
  let bridgesFrom: { lon: number; lat: number; ele: number } | null = null
  let hungOver: RoadClearance[] = []
  // a suspension bridge's towers once found: the map lets go of tiles the camera has left
  const towersSeen = new Map<Bridge, Tower[]>()

  // detail on the ground over the blurry photos (see ground.ts): fine up close, bigger shapes further off
  const groundSource: GroundSource = {
    height: (lon, lat) => {
      const e = map?.queryTerrainElevation([lon, lat])
      return e === undefined || e === null || (e === 0 && !(frame && nearSeaLevel(frame))) ? null : e
    },
    cover: (box) => {
      const found = map && featuresNear(map, 'landcover', box)
      if (!found) return null
      const out: CoverPolygon[] = []
      for (const f of found) {
        const cover = COVER[String(f.properties.class)]
        if (!cover) continue
        const g = f.geometry
        const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
        for (const rings of polys) out.push({ cover, rings })
      }
      // and the water, which the land's detail stays off (the water's own surface goes there)
      for (const f of (map && featuresNear(map, 'water', box)) ?? []) {
        const g = f.geometry
        const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
        for (const rings of polys) out.push({ cover: 'water', rings })
      }
      return out
    },
    // well along the route both ways, so the bends above and below a hairpin get their asphalt too; not over a bridge
    // (its road is on the deck, and the ground under it stays as it is)
    road: () => {
      if (!frame) return []
      const last = points[points.length - 1]?.distM ?? 0
      const out: LonLat[][] = []
      let piece: LonLat[] = []
      for (let m = Math.max(0, frame.atM - 1500); m <= Math.min(last, frame.atM + 2500); m += 4) {
        if (bridgeAt(journey.bridges, m)) {
          if (piece.length > 1) out.push(piece)
          piece = []
        } else piece.push(pointAt(points, m))
      }
      if (piece.length > 1) out.push(piece)
      return out
    },
  }
  // the water over the map's seas, lakes and rivers (see ground.ts): at the water's own level, which where the road
  // crosses is under the embankment it was pressed into the ground on (terrain.ts), not up it
  const waterSource: GroundSource = {
    height: (lon, lat) => naturalHeight(lon, lat) ?? groundSource.height(lon, lat),
    cover: (box) => {
      const found = map && featuresNear(map, 'water', box)
      if (!found) return null
      const out: CoverPolygon[] = []
      for (const f of found) {
        const g = f.geometry
        const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
        for (const rings of polys) out.push({ cover: 'water', rings })
      }
      return out
    },
    road: () => [],
  }
  const grounds = [new GroundDetail(groundSource, NEAR_GROUND), new GroundDetail(groundSource, FAR_GROUND), new GroundDetail(waterSource, NEAR_WATER), new GroundDetail(waterSource, FAR_WATER)]
  for (const g of grounds) groundScene.add(g.mesh)

  // taken off the map: a rig still being built is freed as soon as it's done
  let removed = false
  RiderRig.create(kits.rider, kits.look)
    .then((r) => {
      if (removed) return r.dispose()
      rider = r
      scene.add(r.root)
    })
    .catch((e: unknown) => console.error('[riders] the rider could not be built', e))
  const coachFace = coachHeads && coachHeads.heads.length > 0 ? new PhotoHead(coachHeads.personaId, coachHeads.heads) : null
  RiderRig.create(kits.coach)
    .then((r) => {
      if (removed) return r.dispose()
      coach = r
      if (coachFace) r.wearHead(coachFace.root)
      r.root.visible = false
      scene.add(r.root)
    })
    .catch((e: unknown) => console.error('[riders] the coach could not be built', e))
  // for looking at the riders from the console while this is a prototype; `dev.stand` holds a pose
  const dev = { stand: null as boolean | null, grip: null as Grip | null, cam: null as { back: number; side: number; up: number } | null }
  if (import.meta.env.DEV)
    Object.assign(window, {
      __riders: {
        scene,
        groundScene,
        dev,
        rider: () => rider,
        coach: () => coach,
        frame: () => frame,
        anchor: () => anchor,
        map: () => map,
      },
    })

  const local = (lon: number, lat: number, ele: number, out = new THREE.Vector3()) => {
    const a = anchor!
    return out.set((lon - a.lon) * M_PER_DEG * Math.cos((a.lat * Math.PI) / 180), ele - a.ele, -(lat - a.lat) * M_PER_DEG)
  }

  /** The ground as the map draws it `d` m ahead of someone, or null where it hasn't loaded (MapLibre answers 0 there). */
  const groundAhead = (p: Placed, d: number): number | null => {
    const h = (p.heading * Math.PI) / 180
    const e = map?.queryTerrainElevation([p.lon + (Math.sin(h) * d) / (M_PER_DEG * Math.cos((p.lat * Math.PI) / 180)), p.lat + (Math.cos(h) * d) / M_PER_DEG])
    return e === undefined || e === null || (e === 0 && Math.abs(p.ele) >= 40) ? null : e
  }

  const place = (rig: RiderRig, p: Placed, dt: number) => {
    // set down on the ground under both tyres, as drawn, so neither wheel sinks into the road where it
    // steepens or bends (the grade the rider was given is measured along the road, over a few metres)
    const [rearZ, frontZ] = rig.contacts
    const rear = groundAhead(p, rearZ)
    const front = groundAhead(p, frontZ)
    const fits = !p.deck && rear !== null && front !== null
    const pitch = fits ? Math.atan2(front - rear, frontZ - rearZ) : Math.atan(p.gradePct / 100)
    local(p.lon, p.lat, fits ? rear - rearZ * ((front - rear) / (frontZ - rearZ)) : p.ele, rig.root.position)
    // facing the bearing (the model faces +Z, which is south here), pitched up or down the grade, leaning into the bend
    rig.root.rotation.set(-pitch, Math.PI - (p.heading * Math.PI) / 180, (p.lean * Math.PI) / 180, 'YXZ')
    rig.update(dt, { cadence: p.cadence, speedMps: p.speedMps, standing: dev.stand ?? p.standing, grip: dev.grip ?? p.grip, effort: p.effort })
  }

  /** The woods around a stretch of road, from the base map's land cover; null while its tiles are still on the way. */
  const woodsIn = (box: [number, number, number, number]): Woods[] | null => {
    const found = map && featuresNear(map, 'landcover', box, ['==', ['get', 'class'], 'wood'])
    if (!found) return null
    const out: Woods[] = []
    for (const f of found) {
      const g = f.geometry
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
      for (const rings of polys) {
        const b = bboxOf(rings[0] ?? [])
        if (b[0] <= box[2] && b[2] >= box[0] && b[1] <= box[3] && b[3] >= box[1]) out.push({ bbox: b, rings })
      }
    }
    return out
  }

  const growTrees = (f: RiderLayerFrame) => {
    if (!map) return
    const started = performance.now()
    // this pass counts as done here, even if it has to stop short: only the retry timer brings it back early,
    // never every frame (asking the map for its features is too slow for that)
    treesAtM = f.atM
    treesAgainAt = Infinity
    heightSamples = []
    heightsSeen = 0
    const step = 6
    const fromM = f.atM - f.dir * 150
    const toM = f.atM + f.dir * 1400
    const [w0, s0] = pointAt(points, Math.min(fromM, toM))
    const [w1, s1] = pointAt(points, Math.max(fromM, toM))
    const pad = 0.01
    const woods = woodsIn([Math.min(w0, w1) - pad, Math.min(s0, s1) - pad, Math.max(w0, w1) + pad, Math.max(s0, s1) + pad])
    const road = roadNear(f)
    if (!woods) {
      // the land cover isn't in yet: the buildings can still go up, and the trees come on the retry
      treesAgainAt = performance.now() + RETRY_MS
      growTown(f, road)
      return
    }
    // the buildings first: trees are kept a crown's width clear of them, and the town is built from the same outlines
    const footprints = footprintsIn(map, townBox(f))
    const builtOver = nearBuildings(footprints ?? [], TREE_CLEAR_M)
    const m4 = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const color = new THREE.Color()
    const pos = new THREE.Vector3()
    let t = 0
    let sp = 0
    let bl = 0
    let missing = 0
    const lo = Math.floor(Math.min(fromM, toM) / step)
    const hi = Math.floor(Math.max(fromM, toM) / step)
    for (let i = lo; i <= hi && t < MAX_TREES - 1; i++) {
      for (const side of [-1, 1]) {
        for (let row = 0; row < 3; row++) {
          const k = (i * 2 + (side > 0 ? 1 : 0)) * 3 + row
          if (hash(k) > 0.75) continue
          const alongM = i * step + hash(k + 7) * step
          const off = 6.5 + row * 13 + hash(k + 13) * 11
          const [lon, lat] = pointAt(points, alongM)
          const brg = ((headingAt(points, alongM, 10) + 90 * side) * Math.PI) / 180
          const tlat = lat + (Math.cos(brg) * off) / M_PER_DEG
          const tlon = lon + (Math.sin(brg) * off) / (M_PER_DEG * Math.cos((lat * Math.PI) / 180))
          // only where the map has woods: not in fields, lakes or towns
          if (!woods.some((w) => tlon >= w.bbox[0] && tlon <= w.bbox[2] && tlat >= w.bbox[1] && tlat <= w.bbox[3] && inside(tlon, tlat, w.rings))) continue
          // nor through a building (the map's woods often run over the buildings in a park)
          if (builtOver(tlon, tlat)) continue
          const ele = map.queryTerrainElevation([tlon, tlat])
          // no height yet (its terrain tile hasn't loaded): left for the next pass rather than planted at sea level
          if (ele === null || (ele === 0 && !nearSeaLevel(f))) {
            missing++
            continue
          }
          noteHeight(tlon, tlat, ele)
          local(tlon, tlat, ele, pos)
          q.setFromAxisAngle(UP, hash(k + 3) * 6.3)
          // up in the mountains it's mostly spruce, lower down mostly broadleaf
          const spruce = hash(k + 31) < (ele > 1300 ? 0.88 : 0.3)
          const h = spruce ? 12 + hash(k + 21) * 13 : 9 + hash(k + 21) * 8
          // clear of the road (this bend, or the one above on a hairpin), crown and all
          if (road.distance(pos.x, pos.z) < ROAD_HALF_M + 1 + h * (spruce ? 0.24 : 0.33) * 0.8) continue
          m4.compose(pos.clone().setY(pos.y + h * 0.15), q, new THREE.Vector3(1 + h * 0.02, h * 0.3, 1 + h * 0.02))
          trunks.setMatrixAt(t++, m4)
          if (spruce) {
            m4.compose(pos.clone().setY(pos.y + h * 0.18), q, new THREE.Vector3(h * 0.24, h * 0.86, h * 0.24))
            spruces.setMatrixAt(sp, m4)
            spruces.setColorAt(sp++, color.setHSL(0.34 + hash(k + 5) * 0.06, 0.38, 0.13 + hash(k + 9) * 0.07))
          } else {
            m4.compose(pos.clone().setY(pos.y + h * 0.62), q, new THREE.Vector3(h * 0.33, h * 0.36, h * 0.33))
            broadleaves.setMatrixAt(bl, m4)
            broadleaves.setColorAt(bl++, color.setHSL(0.22 + hash(k + 5) * 0.08, 0.42, 0.2 + hash(k + 9) * 0.1))
          }
        }
      }
    }
    trunks.count = t
    spruces.count = sp
    broadleaves.count = bl
    treesFrom = { ...anchor! }
    for (const m of [trunks, spruces, broadleaves]) {
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
    if (missing > t * 0.25) treesAgainAt = performance.now() + RETRY_MS
    growTown(f, road, footprints ?? undefined)
    if (import.meta.env.DEV) Object.assign(window, { __sceneryMs: Math.round(performance.now() - started) })
  }

  /**
   * The journey's road around the rider as a centre line, for keeping trees and buildings off it: well
   * behind and ahead, so on a hairpin climb the bends above and below count too.
   */
  const roadNear = (f: RiderLayerFrame) => {
    const last = points[points.length - 1]?.distM ?? 0
    const a = Math.max(0, Math.min(f.atM - f.dir * 800, f.atM + f.dir * 2000))
    const b = Math.min(last, Math.max(f.atM - f.dir * 800, f.atM + f.dir * 2000))
    const line = []
    for (let m = a; m <= b; m += 4) {
      const [lon, lat] = pointAt(points, m)
      const p = local(lon, lat, 0)
      line.push({ x: p.x, z: p.z })
    }
    return new RoadClearance(line)
  }

  /** Where the town goes: a few hundred metres either side of the road, from a little behind to a good way ahead. */
  const townBox = (f: RiderLayerFrame): [number, number, number, number] => {
    const ends = [pointAt(points, f.atM - f.dir * 200), pointAt(points, f.atM + f.dir * 300), pointAt(points, f.atM + f.dir * 700)]
    const pad = 0.003
    return [Math.min(...ends.map((e) => e[0])) - pad, Math.min(...ends.map((e) => e[1])) - pad, Math.max(...ends.map((e) => e[0])) + pad, Math.max(...ends.map((e) => e[1])) + pad]
  }

  /**
   * After map tiles arrive: built again if they hold more buildings than the town has. At the start
   * of a ride the first pass runs before most of the map is in, and would otherwise stand half empty
   * until the rider had gone on 250 m. Counting is quick (~8 ms); building is what's slow.
   */
  const checkTown = (f: RiderLayerFrame) => {
    if (!map) return
    const found = footprintsIn(map, townBox(f))
    if (found && found.length > townCount * 1.1 + 5) growTown(f, roadNear(f), found)
    // or a suspension bridge near the rider whose towers haven't been seen yet: built again, in case they've come in
    else if (journey.bridges.some((b) => isHung(b) && b.toM > f.atM - BRIDGES_BEHIND_M && b.fromM < f.atM + BRIDGES_AHEAD_M && !towersSeen.get(b)?.length)) growBridges(f)
  }

  /** Whether the ground under the scenery has moved since it was set down (finer elevation tiles came in). */
  const groundMoved = (): boolean => {
    if (!map) return false
    const sea = frame ? nearSeaLevel(frame) : false
    return heightSamples.some((h) => {
      const e = map!.queryTerrainElevation([h.lon, h.lat])
      return e !== null && !(e === 0 && !sea) && Math.abs(e - h.ele) > HEIGHT_DRIFT_M
    })
  }

  const isHung = (b: Bridge) => b.structure === 'suspension' || b.structure === 'simple-suspension'

  /** Where the road is `d` along it, carried on straight past either end (for a bridge the journey starts or ends on). */
  const roadAt = (d: number): [number, number] => {
    const last = points[points.length - 1]?.distM ?? 0
    if (d >= 0 && d <= last) return pointAt(points, d)
    const end = d < 0 ? 0 : last
    const brg = ((headingAt(points, d < 0 ? 0 : Math.max(0, last - 20), 20) + (d < 0 ? 180 : 0)) * Math.PI) / 180
    const off = d < 0 ? -d : d - last
    const [lon, lat] = pointAt(points, end)
    return [lon + (Math.sin(brg) * off) / (M_PER_DEG * Math.cos((lat * Math.PI) / 180)), lat + (Math.cos(brg) * off) / M_PER_DEG]
  }

  /** A suspension bridge's towers, from the map's tall shapes along it (none while its tiles are still on the way). */
  const towersOf = (b: Bridge): Tower[] => {
    if (!map) return []
    const along: { m: number; lon: number; lat: number }[] = []
    for (let m = b.fromM; m <= b.toM + 4; m += 8) {
      const [lon, lat] = roadAt(Math.min(m, b.toM))
      along.push({ m: Math.min(m, b.toM), lon, lat })
    }
    const pad = 0.0006
    const box: [number, number, number, number] = [
      Math.min(...along.map((a) => a.lon)) - pad,
      Math.min(...along.map((a) => a.lat)) - pad,
      Math.max(...along.map((a) => a.lon)) + pad,
      Math.max(...along.map((a) => a.lat)) + pad,
    ]
    const cos = Math.cos((along[0]!.lat * Math.PI) / 180)
    const hits: { m: number; top: number; colour: string | null }[] = []
    for (const f of featuresNear(map, 'building', box) ?? []) {
      const h = Number(f.properties?.render_height)
      if (!(h > 0)) continue
      const g = f.geometry
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
      for (const rings of polys) {
        const ring = rings[0]
        if (!ring?.length) continue
        let cx = 0
        let cy = 0
        for (const [x = 0, y = 0] of ring) {
          cx += x
          cy += y
        }
        cx /= ring.length
        cy /= ring.length
        let best = Infinity
        let at = 0
        for (const a of along) {
          const d = Math.hypot((cx - a.lon) * M_PER_DEG * cos, (cy - a.lat) * M_PER_DEG)
          if (d < best) {
            best = d
            at = a.m
          }
        }
        if (best > TOWER_REACH_M) continue
        const base = naturalHeight(cx, cy) ?? map.queryTerrainElevation([cx, cy]) ?? 0
        const colour = f.properties?.colour
        hits.push({ m: at, top: base + h, colour: typeof colour === 'string' ? colour : null })
      }
    }
    return towersFrom(hits, journey.deckAt)
  }

  /** The bridges from a little behind the rider to a good way ahead, built again with each pass (the ground under them comes in finer). */
  const growBridges = (f: RiderLayerFrame) => {
    if (!map) return
    for (const b of bridgesBuilt) {
      bridgeGroup.remove(b.group)
      b.dispose()
    }
    bridgesBuilt = []
    hungOver = []
    const lo = Math.min(f.atM - f.dir * BRIDGES_BEHIND_M, f.atM + f.dir * BRIDGES_AHEAD_M)
    const hi = Math.max(f.atM - f.dir * BRIDGES_BEHIND_M, f.atM + f.dir * BRIDGES_AHEAD_M)
    const m = map
    const last = points[points.length - 1]?.distM ?? 0
    const on: BridgeRoad = {
      at: roadAt,
      deck: journey.deckAt,
      // the ground under it as it is (not pressed up to the road). Where the map answers 0 it may not have loaded yet (or
      // it's the sea): noted, so the bridge is built again once the ground there moves
      ground: (lon, lat) => {
        const natural = naturalHeight(lon, lat)
        if (natural !== null) return natural
        const e = m.queryTerrainElevation([lon, lat])
        if (e !== null) noteHeight(lon, lat, e)
        return e
      },
      toLocal: (lon, lat, ele) => local(lon, lat, ele),
      stripe: journey.stripeAt,
    }
    for (const b of journey.bridges) {
      if (b.toM < lo || b.fromM > hi) continue
      const hangs = isHung(b)
      const len = b.toM - b.fromM
      const startsOn = b.fromM <= 1
      const endsOn = b.toM >= last - 1
      // a bridge the journey starts or ends on carries on past it: a little way, or for a suspension bridge to its far tower
      // and on to its anchorage
      const extend = (before: number, after: number): Bridge => ({ ...b, fromM: startsOn ? b.fromM - before : b.fromM, toM: endsOn ? b.toM + after : b.toM })
      let towers: Tower[] = []
      if (hangs) {
        const found = towersOf(extend(len * 1.5, len * 1.5))
        const seen = towersSeen.get(b) ?? []
        towers = found.length >= seen.length ? found : seen
        towersSeen.set(b, towers)
        // just the one tower found, on the journey's side (the Golden Gate's journey starts in the middle of its main span,
        // and the map hasn't the far tower in yet): the far side mirrors it
        const lone = towers[0]
        if (towers.length === 1 && lone && startsOn && lone.atM > b.fromM) towers = [{ ...lone, atM: 2 * b.fromM - lone.atM }, lone]
        else if (towers.length === 1 && lone && endsOn && lone.atM < b.toM) towers = [lone, { ...lone, atM: 2 * b.toM - lone.atM }]
      }
      const plain = Math.min(len, 150)
      const anchorage = len * 0.27
      const first = towers[0]
      const lastTower = towers[towers.length - 1]
      const whole = extend(Math.max(plain, first && first.atM < b.fromM ? b.fromM - first.atM + anchorage : 0), Math.max(plain, lastTower && lastTower.atM > b.toM ? lastTower.atM - b.toM + anchorage : 0))
      const built = buildBridge(whole, on, towers, [lo - 200, hi + 200])
      bridgeGroup.add(built.group)
      bridgesBuilt.push(built)
      if (built.missing) treesAgainAt = Math.min(treesAgainAt, performance.now() + RETRY_MS)
      if (suspended(whole, towers)) {
        const line: { x: number; z: number }[] = []
        for (let d = whole.fromM - TOWER_REACH_M; d <= whole.toM + TOWER_REACH_M; d += 4) {
          const [lon, lat] = roadAt(d)
          const p = local(lon, lat, 0)
          line.push({ x: p.x, z: p.z })
        }
        hungOver.push(new RoadClearance(line))
      }
    }
    bridgesFrom = { ...anchor! }
  }

  /** The buildings within a few hundred metres of the road from a little behind to a good way ahead. */
  const growTown = (f: RiderLayerFrame, road: RoadClearance, known?: Footprint[]) => {
    if (!map) return
    growBridges(f)
    const found = known ?? footprintsIn(map, townBox(f))
    if (!found) {
      treesAgainAt = Math.min(treesAgainAt, performance.now() + RETRY_MS)
      return
    }
    townCount = found.length
    const m = map
    // a height of exactly 0 is what the map says before its terrain has loaded, unless the road really is at sea level
    const sea = nearSeaLevel(f)
    const built = buildTown(
      found,
      (lon, lat, ele) => local(lon, lat, ele),
      (lon, lat) => {
        const e = m.queryTerrainElevation([lon, lat])
        if (e === null || (e === 0 && !sea)) return null
        noteHeight(lon, lat, e)
        return e
      },
      (ring) => road.blocks(ring, ROAD_HALF_M + BUILDING_SET_BACK_M) || hungOver.some((c) => c.blocks(ring, TOWER_REACH_M)),
    )
    for (const w of townWalls) {
      w.mesh.geometry.dispose()
      w.mesh.geometry = built.walls[w.facade]
    }
    townRoofs.geometry.dispose()
    townRoofs.geometry = built.roofs
    townFrom = { ...anchor! }
    if (built.missing > found.length * 0.25) treesAgainAt = Math.min(treesAgainAt, performance.now() + RETRY_MS)
  }

  // a base map tile has come in: once the burst is over, see whether it brought more buildings
  const onTile = (e: MapSourceDataEvent) => {
    if (!e.tile) return
    if (e.sourceId === 'openmaptiles') townCheckAt = Math.min(townCheckAt, performance.now() + TOWN_CHECK_MS)
    // and an elevation tile for the 3D ground: once the burst is over, see whether the ground moved under the scenery
    else if (e.sourceId === map?.getTerrain()?.source) groundCheckAt = Math.min(groundCheckAt, performance.now() + TOWN_CHECK_MS)
  }

  const layer: CustomLayerInterface = {
    id: ID,
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      map = m
      m.on('sourcedata', onTile)
      renderer = new THREE.WebGLRenderer({
        canvas: m.getCanvas(),
        context: gl,
        antialias: true,
      })
      renderer.autoClear = false
    },
    onRemove() {
      removed = true
      map?.off('sourcedata', onTile)
      for (const g of grounds) g.dispose()
      for (const b of bridgesBuilt) b.dispose()
      rider?.dispose()
      coach?.dispose()
      rider = coach = null
      coachFace?.dispose()
      // the rest of the scene: the trees and the town (their geometry, materials and the facades' textures)
      disposeTree(scene)
      renderer?.dispose()
      renderer = null
      map = null
    },
    render(_gl, args) {
      if (!renderer || !frame) return
      const perf0 = performance.now()
      const now = performance.now()
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const r = frame.rider
      const far = anchor ? Math.hypot((r.lon - anchor.lon) * M_PER_DEG * Math.cos((r.lat * Math.PI) / 180), (r.lat - anchor.lat) * M_PER_DEG) : Infinity
      // moved on when far from the rider, or when it was set before the ground under it had a height
      if (far > REBASE_M || (anchor && anchor.ele === 0 && r.ele !== 0)) {
        anchor = { lon: r.lon, lat: r.lat, ele: r.ele }
        treesAtM = -Infinity
      }
      // the terrain loads after the first frames, so the trees are grown again until they all have somewhere to stand
      if (now > groundCheckAt) {
        groundCheckAt = Infinity
        // set down again on the ground as it now is: the trees, and the buildings with them
        if (groundMoved()) treesAtM = -Infinity
      }
      if (Math.abs(frame.atM - treesAtM) > TREES_EVERY_M || now > treesAgainAt) growTrees(frame)
      else if (now > townCheckAt) {
        townCheckAt = Infinity
        checkTown(frame)
      }
      if (rider) place(rider, r, dt)
      if (coach) {
        coach.root.visible = !!frame.coach
        if (frame.coach) place(coach, frame.coach, dt)
      }
      const at = rider?.root.position ?? local(r.lon, r.lat, r.ele)
      for (const g of grounds) g.update(pointAt(points, frame.atM + frame.dir * g.level.aheadM), r.ele, local, at)
      if (treesFrom) for (const m of [trunks, spruces, broadleaves]) local(treesFrom.lon, treesFrom.lat, treesFrom.ele, m.position)
      if (townFrom) for (const m of [...townWalls.map((w) => w.mesh), townRoofs]) local(townFrom.lon, townFrom.lat, townFrom.ele, m.position)
      if (bridgesFrom) local(bridgesFrom.lon, bridgesFrom.lat, bridgesFrom.ele, bridgeGroup.position)
      const a = anchor!
      const mc = MercatorCoordinate.fromLngLat([a.lon, a.lat])
      const s = mc.meterInMercatorCoordinateUnits()
      // heights go into the map's units as MapLibre's terrain does: at the latitude of the camera's centre, not
      // the anchor's. At the anchor's, 1,400 m of altitude with the anchor 600 m north or south of the camera came
      // out 15 cm off the drawn ground (more higher up), sinking the bikes and hiding the ground detail
      const up = map ? MercatorCoordinate.fromLngLat(map.getCenter()).meterInMercatorCoordinateUnits() : s
      const model = new THREE.Matrix4()
        .makeTranslation(mc.x, mc.y, a.ele * up)
        .scale(new THREE.Vector3(s, -s, up))
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))
      camera.projectionMatrix = new THREE.Matrix4().fromArray(Array.from(args.defaultProjectionData.mainMatrix)).multiply(model)
      renderer.resetState()
      // the camera in the scene: where the projection sends points at infinite depth from
      eye.set(0, 0, 1, 0).applyMatrix4(camera.projectionMatrix.clone().invert())
      const camAt = new THREE.Vector3(eye.x / eye.w, eye.y / eye.w, eye.z / eye.w)
      for (const g of grounds) {
        g.setEye(camAt)
        g.tick(now / 1000)
      }
      if (coachFace && coach?.root.visible && frame.coach) coachFace.update(now, frame.coach.cadence, camAt)
      coachTag = null
      if (coach?.root.visible && frame.coach && map) {
        coach.overHead(tagAt)
        tagClip.set(tagAt.x, tagAt.y, tagAt.z, 1).applyMatrix4(camera.projectionMatrix)
        // in front of the camera only (behind it, the projection would put them on screen mirrored)
        if (tagClip.w > 0) {
          const c = map.getCanvas()
          coachTag = { x: ((tagClip.x / tagClip.w + 1) / 2) * c.clientWidth, y: ((1 - tagClip.y / tagClip.w) / 2) * c.clientHeight }
        }
      }
      renderer.render(groundScene, camera)
      renderer.render(scene, camera)
      if (import.meta.env.DEV) Object.assign(window, { __layerMs: Math.round(performance.now() - perf0) })
    },
  }

  return {
    layer,
    dev,
    id: ID,
    /** Where the coach's name tag goes, px from the map's top left, as of the last frame drawn; null when they're not in it. */
    coachTag: () => coachTag,
    set(f: RiderLayerFrame) {
      frame = f
    },
  }
}
