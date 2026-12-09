import * as THREE from 'three'
import type { Look } from '@core/wardrobe'

// What's more than paint: bronze greaves down the shins, and the cape that
// goes with the breastplate. Each piece is built where its
// bone is in the rest pose and handed to that bone, so it moves with the body.

export interface ArmourPiece {
  bone: string
  mesh: THREE.Object3D
}

/** Rest-pose joint positions, m: knee, ankle and shoulder (left side; the right mirrors x). */
const KNEE = new THREE.Vector3(0.114, 0.542, -0.036)
const ANKLE_Y = 0.1
const SHOULDER = new THREE.Vector3(0.212, 1.455, -0.065)
/**
 * The cape, m: wide at the shoulders, wider at the hem. Down the back it stands `clear` off the body to miss the
 * hips; `past` that share of its length (beyond the hips) it falls away by `drop`·(share − past)² toward the
 * front of the rest pose, which on a rider leaning onto the bars is down, over the back of the bike.
 */
const CAPE = { top: 0.42, flare: 1.5, length: 0.95, swing: 0, clear: 0.06, past: 0.62, drop: 1.6 }

export function buildArmour(look: Look): ArmourPiece[] {
  const out: ArmourPiece[] = []
  if (look.pants.pattern === 'greaves') {
    const metal = new THREE.MeshStandardMaterial({ color: look.pants.trim, roughness: 0.38, metalness: 0.4, side: THREE.DoubleSide })
    for (const s of ['l', 'r'] as const) {
      const sx = s === 'l' ? 1 : -1
      const h = KNEE.y - ANKLE_Y - 0.04
      // round the front of the shin, wider at the calf
      const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.047, h, 18, 1, true, -Math.PI * 0.62, Math.PI * 1.24), metal)
      greave.position.set(sx * KNEE.x, ANKLE_Y + 0.02 + h / 2, KNEE.z + 0.012)
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 8, -Math.PI * 0.5, Math.PI, 0, Math.PI * 0.6), metal)
      knee.rotation.x = Math.PI / 2
      knee.position.set(sx * KNEE.x, KNEE.y + 0.01, KNEE.z + 0.03)
      const g = new THREE.Group()
      g.add(greave, knee)
      out.push({ bone: `calf_${s}`, mesh: g })
    }
  }
  if (look.jersey.cape) {
    // pinned at the shoulders, lying along the back, then falling away behind the saddle
    const geo = new THREE.PlaneGeometry(CAPE.top, CAPE.length, 8, 14)
    const p = geo.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const down = 0.5 - p.getY(i) / CAPE.length // 0 at the shoulders, 1 at the hem
      const x = p.getX(i) * (1 + (CAPE.flare - 1) * down)
      // folds that deepen toward the hem
      const fall = down > CAPE.past ? CAPE.drop * (down - CAPE.past) ** 2 : 0
      const z = Math.sin(x * 22 + down * 3) * 0.03 * down - CAPE.clear * Math.min(1, down / CAPE.past) + fall
      p.setXYZ(i, x, -down * CAPE.length, z)
    }
    geo.computeVertexNormals()
    const cape = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: look.jersey.cape, roughness: 0.9, side: THREE.DoubleSide }))
    cape.position.set(0, SHOULDER.y + 0.02, SHOULDER.z - 0.075)
    cape.rotation.x = CAPE.swing
    const g = new THREE.Group()
    g.add(cape)
    // the brass discs that pin it, on the front of each shoulder
    const brass = new THREE.MeshStandardMaterial({ color: look.jersey.trim[1] ?? '#e8c374', roughness: 0.3, metalness: 0.5 })
    for (const sx of [-1, 1]) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.008, 16), brass)
      pin.rotation.x = Math.PI / 2
      pin.position.set(sx * 0.14, SHOULDER.y + 0.005, 0.085)
      g.add(pin)
    }
    out.push({ bone: 'spine_03', mesh: g })
  }
  return out
}
