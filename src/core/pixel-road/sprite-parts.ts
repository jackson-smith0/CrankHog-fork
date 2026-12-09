// The pieces a sprite is drawn with, shared by the cast (sprites.ts) and the
// rider's wardrobe (sprites-wardrobe.ts): the kit's colours, and a small canvas
// that marks each pixel with the part it belongs to.
import { alpha, type Pixel } from './color'

/** Pixel parts, kept beside the colours so tests can check how a sprite is put together. */
export const PART = { none: 0, body: 1, outline: 2, tusk: 3, snout: 4, wheel: 5 } as const

export interface Kit {
  jersey: Pixel
  jerseyShade: Pixel
  shorts: Pixel
  shortsFar: Pixel
  skin: Pixel
  skinFar: Pixel
  shoe: Pixel
  frame: Pixel
  frameFar: Pixel
  tire: Pixel
  spoke: Pixel
  hub: Pixel
  helmet: Pixel
  stripe: Pixel
  head: 'human' | 'hog'
}

export const W = 72
export const H = 64
export const OX = 34
export const OY = 58

export class Canvas {
  readonly px = new Uint32Array(W * H)
  readonly part = new Uint8Array(W * H)
  dot(x: number, y: number, c: Pixel, part: number = PART.body): void {
    const X = Math.round(x)
    const Y = Math.round(y)
    if (X < 0 || Y < 0 || X >= W || Y >= H) return
    this.px[Y * W + X] = c >>> 0
    this.part[Y * W + X] = part
  }
  rect(x: number, y: number, w: number, h: number, c: Pixel, part: number = PART.body): void {
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) this.dot(x + xx, y + yy, c, part)
  }
  line(x0: number, y0: number, x1: number, y1: number, c: Pixel, th = 1, part: number = PART.body): void {
    let X0 = Math.round(x0)
    let Y0 = Math.round(y0)
    const X1 = Math.round(x1)
    const Y1 = Math.round(y1)
    const dx = Math.abs(X1 - X0)
    const sx = X0 < X1 ? 1 : -1
    const dy = -Math.abs(Y1 - Y0)
    const sy = Y0 < Y1 ? 1 : -1
    let err = dx + dy
    const o = Math.floor((th - 1) / 2)
    for (;;) {
      this.rect(X0 - o, Y0 - o, th, th, c, part)
      if (X0 === X1 && Y0 === Y1) break
      const e2 = 2 * err
      if (e2 >= dy) {
        err += dy
        X0 += sx
      }
      if (e2 <= dx) {
        err += dx
        Y0 += sy
      }
    }
  }
  circle(cx: number, cy: number, r: number, c: Pixel, part: number = PART.body): void {
    const X = Math.round(cx)
    const Y = Math.round(cy)
    let x = r
    let y = 0
    let err = 1 - r
    while (x >= y) {
      for (const [a, b] of [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]] as const) this.dot(X + a, Y + b, c, part)
      y++
      if (err < 0) err += 2 * y + 1
      else {
        x--
        err += 2 * (y - x) + 1
      }
    }
  }
  disc(cx: number, cy: number, r: number, c: Pixel, part: number = PART.body): void {
    const X = Math.round(cx)
    const Y = Math.round(cy)
    const ri = Math.ceil(r)
    for (let dy = -ri; dy <= ri; dy++) {
      const q = r * r - dy * dy
      if (q < 0) continue
      const w = Math.round(Math.sqrt(q))
      this.rect(X - w, Y + dy, 2 * w + 1, 1, c, part)
    }
  }
  /** Lays `src`'s opaque pixels, and their parts, over this one's. */
  paste(src: Canvas): void {
    for (let i = 0; i < src.px.length; i++) {
      if (!alpha(src.px[i] ?? 0)) continue
      this.px[i] = src.px[i]!
      this.part[i] = src.part[i]!
    }
  }
  /** Rings every opaque pixel in the outline colour, on its four sides. */
  outline(c: Pixel): void {
    const src = this.px.slice()
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x
        if (alpha(src[i] ?? 0)) continue
        const near = (x > 0 && alpha(src[i - 1] ?? 0)) || (x < W - 1 && alpha(src[i + 1] ?? 0)) || (y > 0 && alpha(src[i - W] ?? 0)) || (y < H - 1 && alpha(src[i + W] ?? 0))
        if (near) {
          this.px[i] = c >>> 0
          this.part[i] = PART.outline
        }
      }
  }
}

