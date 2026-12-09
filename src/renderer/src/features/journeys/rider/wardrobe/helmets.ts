import * as THREE from 'three'
import type { HelmetLook } from '@core/wardrobe'

// The helmet in each shape, built round its own centre (the middle of the
// head, +Z forward, Y up); the rig puts it on the head bone.

const SHELL_R = 0.118
const SHELL_SCALE = new THREE.Vector3(1, 0.88, 1.26)

const plastic = (color: string, roughness = 0.35) => new THREE.MeshStandardMaterial({ color, roughness })
const bronze = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.4 })

/** The road helmet's dome. */
function dome(mat: THREE.Material, r = SHELL_R): THREE.Mesh {
  const shell = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), mat)
  shell.scale.copy(SHELL_SCALE)
  return shell
}

/** A stripe from front to back over the top. */
function stripe(color: string): THREE.Mesh {
  const s = new THREE.Mesh(new THREE.SphereGeometry(SHELL_R + 0.002, 28, 14, Math.PI * 0.42, Math.PI * 0.16, 0, Math.PI * 0.52), plastic(color, 0.4))
  s.scale.copy(SHELL_SCALE)
  return s
}

/** Little discs of `color` all over the shell. */
function dots(color: string): THREE.Group {
  const g = new THREE.Group()
  const mat = plastic(color, 0.4)
  for (const [theta, phi] of [
    [0.3, 0.35],
    [1.2, 0.5],
    [2.1, 0.3],
    [3.0, 0.55],
    [3.9, 0.35],
    [4.8, 0.5],
    [5.6, 0.32],
    [0.8, 0.95],
    [2.6, 0.95],
    [4.4, 0.95],
    [5.9, 0.9],
    [0, 0],
  ] as const) {
    const n = new THREE.Vector3(Math.sin(phi) * Math.sin(theta), Math.cos(phi), Math.sin(phi) * Math.cos(theta))
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.004, 14), mat)
    d.position.copy(n).multiplyScalar(SHELL_R + 0.001).multiply(SHELL_SCALE)
    d.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.clone().divide(SHELL_SCALE).normalize())
    g.add(d)
  }
  return g
}

export function buildHelmet(h: HelmetLook): THREE.Group {
  const g = new THREE.Group()
  switch (h.shape) {
    case 'road':
      g.add(dome(plastic(h.shell)), h.dots ? dots(h.trim) : stripe(h.trim))
      break
    case 'visor': {
      g.add(dome(plastic(h.shell)))
      // a wraparound lens across the eyes
      const lens = new THREE.Mesh(
        new THREE.SphereGeometry(SHELL_R + 0.012, 28, 8, -Math.PI * 0.32, Math.PI * 0.64, Math.PI * 0.5, Math.PI * 0.2),
        new THREE.MeshStandardMaterial({ color: h.trim, roughness: 0.08, metalness: 0.7, transparent: true, opacity: 0.85 }),
      )
      lens.scale.copy(SHELL_SCALE)
      g.add(lens)
      break
    }
    case 'aero': {
      // the dome, and a long tail swept down the back
      const tail = new THREE.Mesh(new THREE.SphereGeometry(SHELL_R * 0.92, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), plastic(h.shell, 0.25))
      tail.scale.set(0.82, 0.68, 1.75)
      tail.position.set(0, -0.006, -0.055)
      tail.rotation.x = -0.12
      g.add(dome(plastic(h.shell, 0.25)), tail, stripe(h.trim))
      break
    }
    case 'leather': {
      // a padded hairnet: three strips front to back and a band round the head
      const strap = plastic(h.shell, 0.8)
      for (const x of [-0.04, 0, 0.04]) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.015, 8, 32, Math.PI), strap)
        rib.rotation.y = Math.PI / 2
        rib.scale.set(1, 0.88, 1.18).multiplyScalar(1 - Math.abs(x) * 1.6)
        rib.position.set(x, -0.012, 0)
        g.add(rib)
      }
      // the band sits round the crown, not out past it like a brim
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.097, 0.014, 8, 40), plastic(h.trim, 0.8))
      band.rotation.x = Math.PI / 2
      band.scale.set(1, 1.18, 1)
      band.position.y = -0.014
      g.add(band)
      break
    }
    case 'crested': {
      // a full-face bronze helm: the bowl, a band round the eyes left open at the front (the eye slot), and the
      // cheek pieces down to the jaw with a gap between them down the face; a nose guard; a flare over the nape
      const metal = bronze(h.shell)
      metal.side = THREE.DoubleSide
      const edge = bronze(h.trim)
      const R = 0.128
      const scale = new THREE.Vector3(1, 1.12, 1.18)
      /** A piece of the sphere between polar angles t0..t1 (0 at the top), all the way round but for a gap of `gap` radians at the front (+Z). */
      const piece = (t0: number, t1: number, gap: number) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 10, Math.PI / 2 + gap / 2, Math.PI * 2 - gap, t0, t1 - t0), metal)
        m.scale.copy(scale)
        return m
      }
      const BROW = Math.PI * 0.47
      const EYES = Math.PI * 0.56
      const JAW = Math.PI * 0.8
      g.add(piece(0, BROW, 0), piece(BROW, EYES, 1.5), piece(EYES, JAW, 0.42))
      // the brow ridge and the nose guard
      const brow = new THREE.Mesh(new THREE.TorusGeometry(R * Math.sin(BROW) * 1.005, 0.006, 6, 40), edge)
      brow.rotation.x = Math.PI / 2
      brow.scale.set(scale.x, scale.z, 1)
      brow.position.y = R * Math.cos(BROW) * scale.y
      const nose = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.07, 0.01), metal)
      nose.position.set(0, R * Math.cos(EYES) * scale.y - 0.012, R * scale.z * 0.985)
      // the flare over the nape
      const nape = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.95, R * 1.15, 0.05, 24, 1, true, Math.PI * 0.7, Math.PI * 0.6), metal)
      nape.position.set(0, R * Math.cos(JAW) * scale.y - 0.01, -0.01)
      nape.scale.set(1, 1, 1.12)
      // the plume, front to back over the top: a stalk off the crown and a tall fan of red bristles. Turned a
      // quarter about Y, the shape's +x runs to the back of the head, so the fan sweeps lower behind than in front.
      const [back, front] = [0.18, Math.PI - 0.55]
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.05, 0.05), edge)
      stalk.position.set(0, R * scale.y + 0.012, 0)
      const fan = new THREE.Shape()
      fan.absarc(0, 0, 0.25, back, front, false)
      fan.absarc(0, 0, 0.15, front, back, true)
      fan.closePath()
      const fanGeo = new THREE.ExtrudeGeometry(fan, { depth: 0.045, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 24 })
      fanGeo.translate(0, 0, -0.0225)
      const crest = new THREE.Mesh(fanGeo, new THREE.MeshStandardMaterial({ color: h.crest ?? h.trim, roughness: 0.95 }))
      crest.rotation.y = Math.PI / 2
      crest.position.set(0, 0.01, -0.01)
      g.add(brow, nose, nape, stalk, crest)
      break
    }
  }
  return g
}
