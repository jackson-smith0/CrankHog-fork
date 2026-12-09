# Rider wardrobe study Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render every wardrobe item (helmet, jersey, pants, bike, early colours, the Roman set) on the real 2D and 3D riders, side by side on a dev-only page, for review before any picker or unlock code.

**Architecture:** One `Look` spec in `src/core/wardrobe/` (pure data: shapes, patterns, colours, draft unlock rules). `Cyclist` (SVG) and `RiderRig` (three.js) each learn to draw a `Look`; without one they draw exactly as today. A dev page, `wardrobe-lab.html`, lays out a card per item.

**Tech Stack:** TypeScript, React 19 SVG, three.js, vitest, Playwright (screenshots only).

**Spec:** `docs/superpowers/specs/2026-12-05-rider-wardrobe-design.md`

## Global Constraints
- `src/core/wardrobe` imports nothing outside `src/core` (tsconfig.core: ES2023 only).
- Named exports only; small modules; tests beside the code.
- Free defaults reproduce today's rider: helmet `#f3f3f0` with an accent stripe, accent jersey, `#17191e` shorts, `#1e2128` frame.
- No pink kit colours. No national flags, no UCI rainbow bands.
- Exactly one Roman (`secret`) item per slot: `helmet.crested`, `jersey.cuirass`, `pants.greaves`, `bike.chariot`.
- `Cyclist` and `RiderRig.create(kit)` without a look render as before (coach, Sir Loin).
- The lab page is listed in no build (`electron.vite.config.ts`, `vite.web.config.ts` inputs stay unchanged).
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and the session line.

## Review Focus
- A dark kit (black bibs, black frame) on the Night ride-along ground must stay visible: an edge in `--color-ink-faint` under every kit shape.
- A rider photo head with a helmet: the helmet covers the top of the photo, never hides the face.
- `resolveLook` with an unknown or wrong-slot id falls back to that slot's default (a stale id from a later catalogue edit).
- Reduce Motion: the 2D look path still renders legs at rest, no animation.
- The 3D pattern stays put while the body is posed (patterns read the rest pose, not the skinned one).

---

### Task 1: Core wardrobe catalogue

**Files:**
- Create: `src/core/wardrobe/look.ts`, `colours.ts`, `catalog.ts`, `outfit.ts`, `unlock-label.ts`, `index.ts`
- Test: `src/core/wardrobe/catalog.test.ts`, `outfit.test.ts`, `unlock-label.test.ts`

**Interfaces (produces):**
- `type Slot = 'helmet' | 'jersey' | 'pants' | 'bike'`, `SLOTS: readonly Slot[]`
- `HelmetLook { shape: 'road'|'aero'|'leather'|'visor'|'crested'; shell; trim; crest?; dots? }`
- `JerseyLook { pattern: 'plain'|'band'|'hoops'|'sash'|'dots'|'lanes'|'cuirass'; base; trim: readonly string[] }`
- `PantsLook { pattern: 'bibs'|'panel'|'tights'|'knickers'|'warmers'|'greaves'; base; trim; socks }`
- `BikeLook { frame: 'road'|'steel'|'aero'|'track'|'tt'|'gravel'|'chariot'; colour; trim; wheels: 'spoked'|'deep'|'disc'; spokes? }`
- `Look { helmet; jersey; pants; bike }`; colours are hex strings, or `ACCENT = 'accent'`, swapped for the theme accent by `resolveLook`.
- `Unlock = {kind:'free'} | {kind:'rides';count} | {kind:'hours';hours} | {kind:'distance';km} | {kind:'achievement';ids: readonly string[]} | {kind:'month-goal';goal:'distance'|'time'|'climb'} | {kind:'solo';id:'journey'|'workout-2h'|'climb-2000'|'streak-7'} | {kind:'secret';id:'spqr'}`
- `WardrobeItem<S extends Slot> { id: string; slot: S; name: string; look: LookOf<S>; unlock: Unlock; swatch?: true }`
- `CATALOG: readonly WardrobeItem[]`, `itemsFor(slot)`, `itemById(id)`
- `Outfit = Record<Slot, string>`, `DEFAULT_OUTFIT`, `resolveLook(outfit: Partial<Outfit>, accent: string): Look`
- `unlockLabel(u: Unlock, units: UnitSystem): string`

- [ ] Write tests: ids unique and prefixed by slot; each slot has ≥1 free item; exactly one `secret` per slot with the ids above; 8 swatch colours each for jersey and pants with the spec's rules in order (rides 1, rides 3, hours 5, distance 100, rides 10, hours 10, distance 250, hours 20); no colour in the catalogue is pink (hue 320–360 or 0–10 with lightness > 60 %); `resolveLook({}, '#77c3ff')` gives jersey base `#77c3ff`, helmet trim `#77c3ff`, shell `#f3f3f0`, pants base `#17191e`, frame `#1e2128`; an unknown id or a pants id in the helmet slot falls back to the default; `unlockLabel({kind:'distance',km:1000},'metric') === 'Ride 1,000 km in total'` and `'imperial'` gives `'Ride 621 mi in total'`.
- [ ] Run `npx vitest run src/core/wardrobe`: fails (no module).
- [ ] Implement the files; the catalogue values are the spec's tables.
- [ ] Run the tests and `npx tsc -p tsconfig.core.json`: pass.
- [ ] Commit `Wardrobe: the catalogue and looks, in core`.

### Task 2: 2D rider wears a look

**Files:**
- Create: `src/renderer/src/coach/ride-along/wardrobe/kit-geometry.ts` (torso frame, leg segment paths), `KitTorso.tsx`, `KitHelmet.tsx`, `KitBike.tsx`
- Modify: `src/renderer/src/coach/ride-along/Cyclist.tsx`, `src/renderer/src/coach/heads.tsx` (`RiderHead` and `Initials` take `bare?: boolean` to drop their own accent helmet)
- Test: `src/renderer/src/coach/ride-along/wardrobe/kit-geometry.test.ts`

**Interfaces:**
- Consumes: `Look` (Task 1).
- Produces: `CyclistProps.look?: Look`; `legSegments(hip, foot, pattern): { thigh: string; shin: string; sock: string }`.

- [ ] Test `legSegments`: thigh ends at the knee from `knee()`; for `tights` the shin path reaches the ankle in the pants layer; for `bibs` the pants layer stops at the knee.
- [ ] Implement; `Cyclist` with a look draws: far leg (same layers, darkened), wheels per `wheels` (spoked as now, `deep` adds a rim band, `disc` a filled disc in the frame colour), frame per `frame`, chariot shell and figurehead, torso with pattern clipped to the capsule, sleeve to the elbow then skin, near leg, head, helmet over the head. Every kit shape sits on a 1.4-unit wider edge stroke in `var(--color-ink-faint)`.
- [ ] `npx vitest run src/renderer/src/coach` and `npx tsc -p tsconfig.web.json`: pass.
- [ ] Commit `Wardrobe: the ride-along rider wears a look`.

### Task 3: 3D rider wears a look

**Files:**
- Create: `src/renderer/src/features/journeys/rider/wardrobe/kit-paint.ts` (regions, vertex colours, jersey pattern shader), `helmets.ts`, `bikes.ts` (bars, wheels, chariot), `armour.ts` (greaves, shoulder plates)
- Modify: `src/renderer/src/features/journeys/rider/rider-rig.ts`
- Test: `src/renderer/src/features/journeys/rider/wardrobe/kit-paint.test.ts`

**Interfaces:**
- Produces: `RiderRig.create(kit: Kit, look?: Look)`; `lookFromKit(kit: Kit): Look`; `regionOf(bone, y, pants: PantsLook['pattern'])`; `jerseyPatternAt(p: {x,y,z}, j: JerseyLook): number` (index into `[base, ...trim]`, the same function the shader mirrors, so it is testable).

- [ ] Tests: `lookFromKit` keeps the coach's colours; `regionOf` puts a calf vertex at y 0.3 in `pants` for tights and warmers, in `skin` for bibs, in `socks` for knickers below 0.33; `jerseyPatternAt` alternates for hoops across a 0.12 m step and is 0 everywhere for plain.
- [ ] Implement; the rig without a look goes through `lookFromKit`, so there is one path.
- [ ] Tests and typecheck pass; `npm run e2e -- tests/e2e/journeys.spec.ts --trace off` still passes.
- [ ] Commit `Wardrobe: the 3D rider wears a look`.

### Task 4: The study page and screenshots

**Files:**
- Create: `src/renderer/wardrobe-lab.html`, `src/renderer/src/features/journeys/rider/wardrobe-lab.tsx`
- Scratchpad (not committed): the Playwright screenshot script.

- [ ] Page: sections for each slot's designs, the colour swatches, three full outfits, the Roman set. Each card: name, unlock label, 2D in Night and in Track day (theme vars set on the card), 3D side and three-quarter, drawn by one WebGL renderer into card canvases one rig at a time. `?item=<id>` shows one item large with an orbiting live rig.
- [ ] Run `npm run dev:web`, open `/wardrobe-lab.html`, screenshot at deviceScaleFactor 2, look at every card, fix what reads badly, repeat.
- [ ] `npm run check` green.
- [ ] Commit `Wardrobe: the study page`, push, open a draft PR, send the screenshots and a private artifact contact sheet.
