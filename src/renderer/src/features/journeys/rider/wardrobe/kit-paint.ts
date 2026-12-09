import * as THREE from 'three'
import { GLOVES, SKIN, type JerseyLook, type Look, type PantsLook } from '@core/wardrobe'

// Paints the rider's body in a look. The model has no texture coordinates, so
// each vertex gets its kit region from the bone that moves it most and its
// height in the rest pose; jersey patterns are drawn per pixel by a small
// shader from the rest-pose position (so they stay put however the body is
// posed). jerseyPatternAt is the same pattern in TypeScript, for the tests.
// Rest pose: metres, Y up, facing +Z; knee at 0.54, ankle 0.09, shoulder joint at x 0.21.

export type Region = 'jersey' | 'shorts' | 'skin' | 'gloves' | 'shoes' | 'socks'

/** How high up the calf each pattern's pants come down to, m (bibs stop at the knee). */
const CALF_PANTS: Record<PantsLook['pattern'], number> = { bibs: 9, panel: 9, tights: 0.11, warmers: 0.36, knickers: 0.44, greaves: 9 }
/** Where the socks reach up to, m. */
const SOCKS_TOP: Record<PantsLook['pattern'], number> = { bibs: 0.2, panel: 0.2, tights: 0.2, warmers: 0.2, knickers: 0.44, greaves: 0.13 }

/** Which part of the kit a vertex wears, from the bone that moves it most and how high it is. */
export function regionOf(bone: string, y: number, pants: PantsLook['pattern'] = 'bibs'): Region {
  if (/^(foot|ball)/.test(bone)) return 'shoes'
  if (/^calf/.test(bone)) return y >= CALF_PANTS[pants] ? 'shorts' : y < SOCKS_TOP[pants] ? 'socks' : 'skin'
  // a tunic stops well above the knee
  if (/^thigh/.test(bone) && pants === 'greaves') return y > 0.74 ? 'shorts' : 'skin'
  if (/^(thigh|pelvis|root)/.test(bone)) return 'shorts'
  if (/^(spine|clavicle|upperarm)/.test(bone)) return 'jersey'
  if (/^(hand|index|middle|ring|pinky|thumb)/.test(bone)) return 'gloves'
  // the neck's skin reaches down the upper back: below the collar it's jersey
  if (/^neck/.test(bone) && y < 1.53) return 'jersey'
  return 'skin'
}

/** Arm, not torso: past the shoulder joint, in the rest pose's T. */
const ARM_X = 0.21
const HOOP = 0.07
const DOT_CELL = 0.08
const DOT_R = 0.024
const LANES = [1.37, 1.335, 1.3, 1.265]
const LANE_HALF = 0.011
const BAND = [1.25, 1.33] as const
/** The cuirass's sculpting: the rim at the waist, the curve under the chest (y = PEC_Y - PEC_K x²), the belly's ridges. */
const RIM = [0.985, 1.005] as const
const PEC_Y = 1.34
const PEC_K = 1.6
const ABS = [1.12, 1.19]
const LINE = 0.0055
/** The jersey's colours, in the order the pattern indexes them: base, the trims, then skin (a bare arm under a breastplate). */
export const PALETTE_SIZE = 6
const SKIN_I = 5

const fract = (n: number) => n - Math.floor(n)

/** Which palette colour a jersey point (rest pose) wears: 0 is the base, 1.. the trims, 5 skin. */
export function jerseyPatternAt(p: { x: number; y: number; z: number }, j: JerseyLook): number {
  const arm = Math.abs(p.x) > ARM_X
  switch (j.pattern) {
    case 'plain':
      return 0
    case 'band':
      return !arm && p.y > BAND[0] && p.y < BAND[1] ? 1 : 0
    case 'hoops':
      return Math.floor((arm ? Math.abs(p.x) - ARM_X : p.y - 0.9) / HOOP) % 2 === 1 ? 1 : 0
    case 'sash':
      return !arm && Math.abs(p.y - 1.2 - 1.1 * p.x) < 0.05 ? 1 : 0
    case 'dots': {
      const f = [p.x, p.y, p.z].map((c) => fract(c / DOT_CELL) - 0.5)
      return Math.hypot(...f) * DOT_CELL < DOT_R ? 1 : 0
    }
    case 'lanes': {
      if (arm) return 0
      const i = LANES.findIndex((y) => Math.abs(p.y - y) < LANE_HALF)
      return i < 0 ? 0 : i + 1
    }
    case 'cuirass': {
      if (Math.abs(p.x) > 0.23) return SKIN_I
      if (p.y > RIM[0] && p.y < RIM[1]) return 1
      if (p.z <= 0) return Math.abs(p.x) < 0.03 && p.y > 1.05 && p.y < 1.42 ? 2 : 0
      const ax = Math.abs(p.x)
      if (ax < 0.17 && Math.abs(p.y - (PEC_Y - PEC_K * p.x * p.x)) < LINE) return 1
      if (ax < LINE && p.y > 1.05 && p.y < PEC_Y) return 1
      if (ax < 0.09 && ABS.some((y) => Math.abs(p.y - y) < LINE * 0.8)) return 1
      return 0
    }
  }
}

const PATTERN_ID: Record<JerseyLook['pattern'], number> = { plain: 0, band: 1, hoops: 2, sash: 3, dots: 4, lanes: 5, cuirass: 6 }
const f = (n: number) => n.toFixed(4)

/** jerseyPatternAt, in GLSL. */
const GLSL = /* glsl */ `
uniform vec3 uKit[${PALETTE_SIZE}];
uniform int uKitPattern;
varying vec3 vRest;
varying float vKitJersey;
int kitIndex(vec3 p) {
  bool arm = abs(p.x) > ${f(ARM_X)};
  if (uKitPattern == 1) return (!arm && p.y > ${f(BAND[0])} && p.y < ${f(BAND[1])}) ? 1 : 0;
  if (uKitPattern == 2) return int(mod(floor((arm ? abs(p.x) - ${f(ARM_X)} : p.y - 0.9) / ${f(HOOP)}), 2.0)) == 1 ? 1 : 0;
  if (uKitPattern == 3) return (!arm && abs(p.y - 1.2 - 1.1 * p.x) < 0.05) ? 1 : 0;
  if (uKitPattern == 4) return length(fract(p / ${f(DOT_CELL)}) - 0.5) * ${f(DOT_CELL)} < ${f(DOT_R)} ? 1 : 0;
  if (uKitPattern == 5) {
    if (arm) return 0;
    ${LANES.map((y, i) => `if (abs(p.y - ${f(y)}) < ${f(LANE_HALF)}) return ${i + 1};`).join('\n    ')}
    return 0;
  }
  if (uKitPattern == 6) {
    float ax = abs(p.x);
    if (ax > 0.23) return ${SKIN_I};
    if (p.y > ${f(RIM[0])} && p.y < ${f(RIM[1])}) return 1;
    if (p.z <= 0.0) return (ax < 0.03 && p.y > 1.05 && p.y < 1.42) ? 2 : 0;
    if (ax < 0.17 && abs(p.y - (${f(PEC_Y)} - ${f(PEC_K)} * p.x * p.x)) < ${f(LINE)}) return 1;
    if (ax < ${f(LINE)} && p.y > 1.05 && p.y < ${f(PEC_Y)}) return 1;
    if (ax < 0.09 && (${ABS.map((y) => `abs(p.y - ${f(y)}) < ${f(LINE * 0.8)}`).join(' || ')})) return 1;
    return 0;
  }
  return 0;
}
vec3 kitColour(vec3 p) {
  int i = kitIndex(p);
  ${Array.from({ length: PALETTE_SIZE }, (_, i) => `if (i == ${i}) return uKit[${i}];`).join('\n  ')}
  return uKit[0];
}
`

/** The jersey's palette for the shader: base, up to four trims (missing ones repeat the base), skin. */
function palette(j: JerseyLook): THREE.Color[] {
  const out = [j.base, ...[0, 1, 2, 3].map((i) => j.trim[i] ?? j.trim[0] ?? j.base), SKIN].map((c) => new THREE.Color(c))
  return out
}

/** Paints the skinned body in the look, with a jersey shader when the jersey has a pattern. */
export function paintLook(mesh: THREE.SkinnedMesh, look: Look, skin: string): void {
  const g = mesh.geometry.clone()
  const pos = g.getAttribute('position')
  const idx = g.getAttribute('skinIndex')
  const wt = g.getAttribute('skinWeight')
  const names = mesh.skeleton.bones.map((b) => b.name)
  const pants = look.pants
  const pal: Record<Region, THREE.Color> = {
    jersey: new THREE.Color(look.jersey.base),
    shorts: new THREE.Color(pants.base),
    skin: new THREE.Color(skin),
    gloves: new THREE.Color(pants.pattern === 'greaves' ? skin : GLOVES),
    shoes: new THREE.Color(pants.pattern === 'greaves' ? pants.socks : '#f1f1ee'),
    socks: new THREE.Color(pants.socks),
  }
  const colors = new Float32Array(pos.count * 3)
  const jersey = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    let best = 0
    for (let k = 1; k < 4; k++) if (wt.getComponent(i, k) > wt.getComponent(i, best)) best = k
    const bone = names[idx.getComponent(i, best)] ?? ''
    const region = regionOf(bone, pos.getY(i), pants.pattern)
    // the side panel: a stripe down the outside of the thigh
    const panel = pants.pattern === 'panel' && region === 'shorts' && /^thigh/.test(bone) && Math.abs(pos.getX(i)) > 0.178
    const c = panel ? new THREE.Color(pants.trim) : pal[region]
    colors.set([c.r, c.g, c.b], i * 3)
    jersey[i] = region === 'jersey' ? 1 : 0
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 })
  if (look.jersey.pattern !== 'plain') {
    g.setAttribute('rest', pos.clone())
    g.setAttribute('kitJersey', new THREE.BufferAttribute(jersey, 1))
    const uniforms = { uKit: { value: palette(look.jersey) }, uKitPattern: { value: PATTERN_ID[look.jersey.pattern] } }
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 rest;\nattribute float kitJersey;\nvarying vec3 vRest;\nvarying float vKitJersey;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest;\nvKitJersey = kitJersey;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${GLSL}`)
        .replace('#include <color_fragment>', '#include <color_fragment>\nif (vKitJersey > 0.5) diffuseColor.rgb = kitColour(vRest);')
    }
    mat.customProgramCacheKey = () => 'crankhog-kit-jersey'
  }
  mesh.geometry = g
  mesh.material = mat
  mesh.frustumCulled = false
  mesh.castShadow = false
}
