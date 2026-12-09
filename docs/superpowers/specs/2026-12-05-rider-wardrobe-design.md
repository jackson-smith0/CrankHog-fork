# Rider wardrobe: design (phase 1 is the rendering study)

> **Update, Dec 9 (after merging Ray's 1.8.0).** The 2D ride-along scene is gone: Ray replaced it with the Pixel Road (`src/core/pixel-road/`), a 16-bit side-scrolling view whose rider is a pixel sprite (`sprites.ts`, about 40 px tall). The 2D half of the wardrobe now dresses that sprite: `SpriteKey.look`, drawn in `sprites-wardrobe.ts`, passed through `CastInput.look`. The SVG `Cyclist` changes were dropped (Cyclist is now Sir Loin's, in `brand/hog/`). The free defaults are now the Pixel Road rider's own colours (Stayer Blue jersey, navy bibs, white helmet with a côte d'azur stripe, the pale road bike), so the rider in the default outfit is pixel for pixel today's (a test checks), and the 3D rider wears the same. The Roman set became a hoplite-style set at the user's direction: a bronze muscle cuirass with a red cape, a full-face crested helm, a red skirt over bronze greaves, and the chariot. Sections below that describe the SVG cyclist are history.


## Context
Riders want to dress their own on-road character: helmet, jersey, pants and bike. The look has to be identical on the 2D ride-along rider and the 3D road rider. A free starter set is open to all; the rest unlocks through lifetime ride time or distance, existing achievements, monthly challenge goals and a few new solo challenges. A hidden Roman set (centurion helm, breastplate, leg armour, a bike disguised as a war chariot) unlocks all at once when the rider types SPQR on the wardrobe screen. Only the rider's own character wears it; coaches and Sir Loin keep their looks.

This change is the **study**: see every item rendered for real, in both renderers, before any picker, settings or unlock code is written. Phase 2 (outlined at the end) follows once the renders are signed off.

### What exists today
- **2D:** `src/renderer/src/coach/ride-along/Cyclist.tsx`, one SVG (viewBox 140×150, drawn at 104 px in `RideAlong.tsx`) shared by rider, coach and Sir Loin (`brand/hog/HogRider.tsx`). Jersey is one colour on a 13-unit stroke; legs are `ink` strokes; bike is theme greys. The rider's head is `RiderHead` (`coach/heads.tsx`): a photo circle, or initials under an accent half-disc helmet.
- **3D:** `src/renderer/src/features/journeys/rider/rider-rig.ts`, `RiderRig.create(kit: Kit)`. Body is `rider.glb` (CC0, POSITION/NORMAL/skin only, **no UVs**), painted per vertex by bone region (`regionOf`, `paintKit`). Helmet is two sphere caps on the `Head` bone; bike is `buildBike()` from tubes, tori and boxes. Kits come from `kits()` in `features/journeys/TileMap.tsx` (rider: accent jersey, `#17191e` shorts, `#f3f3f0` helmet, `#1e2128` frame).
- **Dev lab:** `src/renderer/rider-lab.html` + `rider/lab.ts`, served only by the dev server ("not in any build").
- **Unlock inputs:** `src/core/metrics/achievements.ts` derives achievements from rides each time, simulated rides excluded. No lifetime time or distance totals exist yet. Monthly goals are `CHALLENGES` in `src/core/community/boards.ts` (500 km, 20 h, 8,849 m).

## Approach
**One look spec in core, read by both renderers.** `src/core/wardrobe/` holds the catalogue as data: each item names a shape and a pattern plus its colours. `Cyclist` and `RiderRig` each implement every shape and pattern from that one spec, so 2D and 3D cannot drift. Rejected: rendering 2D sprites from the 3D model (heavy, and clashes with the flat themed SVG scene); hand-drawn art per renderer per item (drifts the first time anyone edits one side).

## Catalogue for the study (about 6 designs per slot, plus one Roman item per slot)
Fixed colourways per item. The free defaults reproduce today's rider, so nobody's character changes on update. No pink items: Sir Loin stays the only pink thing on the road (BRAND.md). National flags and the UCI rainbow bands are left out.

**Designs**

| Slot | Free | Unlockable (draft rule) |
|---|---|---|
| Helmet | Road white (today's), Road black | Aero teardrop (100 h), Leather hairnet (first FTP test), Climber's dots (8,849 m in a month), Track visor (4 W/kg) |
| Jersey | Plain accent (today's), Club band | Hoops (1,000 km), Sash (100 rides), Polka dot (Everest month), Lane stripes in the track-line colours (20 h month) |
| Pants | Black bibs (today's), Navy bibs | Side panel (50 h), Tights (2,500 km), Retro knickers with argyle socks (early bird + night owl), Knee warmers (7-day streak) |
| Bike | Road (today's), Steel classic (chrome, thin tubes) | Aero deep wheels (5,000 km), Track fixie (complete a journey), TT disc (2 h workout finished), Gravel (2,000 m climbed in a ride) |

**Early colour unlocks (jersey and pants).** Common colours in the plain style, each its own item, coming within the first weeks of riding so a new rider has choices fast:

| Unlocks at | Plain jersey | Plain bibs |
|---|---|---|
| First ride | Red | Grey |
| 3 rides | Blue | White |
| 5 h | Green | Red |
| 100 km | Yellow | Blue |
| 10 rides | Black | Green |
| 10 h | White | Brown |
| 250 km | Orange | Olive |
| 20 h | Purple | Burgundy |

Colours chosen to read on both Night and Track day; no pink. The study shows them as a swatch row per slot rather than a card each.

**Roman set (exactly one item per slot, all unlocked together by SPQR)**

| Slot | Item |
|---|---|
| Helmet | Centurion helm: bronze galea with a transverse red crest |
| Jersey | Breastplate: lorica segmentata, iron bands over the torso and shoulders |
| Pants | Leg armour: bronze greaves |
| Bike | War chariot: road bike in disguise with a bronze chariot shell over the rear wheel, blades on the hubs, a horse-head figurehead on the bars and red spokes |

Unlock rules are shown on each card in the study so they can be judged alongside the look; numbers are tunable in phase 2.

## Work in this phase
Branch `claude/elegant-meitner-cgalwi`. First commit: this design as `docs/superpowers/specs/2026-12-05-rider-wardrobe-design.md`.

1. **`src/core/wardrobe/` (pure, tests beside each file)**
   - `look.ts`: `Look` types. Helmet `{ shape: 'road'|'aero'|'leather'|'visor'|'crested', shell, trim, crest? }`; jersey `{ pattern: 'plain'|'band'|'hoops'|'sash'|'dots'|'lanes'|'cuirass', base, trim[] }`; pants `{ pattern: 'bibs'|'panel'|'tights'|'knickers'|'warmers'|'greaves', base, trim }`; bike `{ frame: 'road'|'steel'|'aero'|'track'|'tt'|'gravel'|'chariot', colour, wheels: 'spoked'|'deep'|'disc' }`.
   - `catalog.ts`: the items above (`id`, `slot`, `name`, `look`, `unlock` as a tagged rule: `free | lifetime-time | lifetime-distance | achievement | month-goal | solo | secret`). The rule is data only in this phase.
   - `outfit.ts`: `DEFAULT_OUTFIT`, `resolveLook(outfit, accent)`; the plain jersey takes the theme accent as today.
   - Plain jersey and plain bibs colourways are items generated from one colour table (`colours.ts`), each with its early rule.
   - Tests: every slot has at least one free item; ids are unique; the default outfit resolves to today's colours; there is exactly one `secret` item per slot.
2. **2D: teach `Cyclist` a look** (`coach/ride-along/Cyclist.tsx`, new helpers in `coach/ride-along/wardrobe/`)
   - Optional `look?: Look`. Without it, render exactly as now (coach and Sir Loin untouched; there is still one bike component).
   - With it: torso becomes a filled shape clipped for patterns (bold only: hoops, sash, band, dots at 3 or 4 per torso); legs draw pants colour to the knee then skin, socks and shoe; helmet drawn over the head slot, on top of a photo when there is one (`RiderHead` gets an optional helmet layer); bike frame paths and wheels per `frame` and `wheels`; chariot shell and figurehead as extra paths that leave the pedalling leg visible.
   - Literal kit colours get a thin Night outline so they hold up on both themes.
3. **3D: teach `RiderRig` a look** (`features/journeys/rider/rider-rig.ts`, split new builders into `rider/wardrobe/` to keep files small)
   - `RiderRig.create(kit, look?)`; the `Kit` path stays for the coach.
   - Patterns: no UVs, so a `MeshStandardMaterial.onBeforeCompile` hook colours from the **bind-pose** position (stable while skinned) plus the existing region mask: hoops by height, sash by a plane, dots by a 3D cell lattice, lorica bands by height on the torso.
   - Helmets: one builder per shape on the `Head` bone (aero tail, leather strap ribs, galea with crest and cheek guards).
   - Armour: greaves as tapered half-cylinders on `calf_*`; the breastplate's shoulder plates on `clavicle_*`, its bands from the torso pattern.
   - Bikes: `buildBike` gains frame variants (tube radii, top-tube slope, flat bars for gravel, bullhorns for track, deep and disc wheels) and the chariot shell (a curved bronze wall round the rear wheel, blades on the hubs, a low-poly horse head on the stem).
4. **The study page** (dev only, like `rider-lab.html`)
   - `src/renderer/wardrobe-lab.html` + `src/renderer/src/features/journeys/rider/wardrobe-lab.tsx`: a grid with one card per item showing the 2D rider in Night and in Track day, the 3D rider side-on and three-quarter (one shared WebGL renderer drawing into each card, to stay under the context limit), the item name and its unlock rule. Rows for the default outfit, every single-item swap, a few full outfits and the full Roman set. `?item=<id>` and `?outfit=` for close-ups.
   - A script (scratchpad, not committed) drives it with Playwright under `npm run dev:web` and saves PNGs at deviceScaleFactor 2. Send them to you, and publish the contact sheet as a private artifact page for side-by-side viewing.

Not in this phase: settings, the wardrobe picker, unlock evaluation, SPQR, cloud sync, docs/BRAND.md changes.

## Phase 2 (after the renders are approved; outline only)
- `settings.wardrobe = { outfit: { helmet, jersey, pants, bike }, secrets: string[] }`, classified `rider` in `src/shared/settings-sync.ts` so it follows the rider to every device.
- `src/core/wardrobe/unlocks.ts`: pure; lifetime moving time and distance from real rides only, achievements from `computeAchievements`, month goals from the `CHALLENGES` targets over the rider's own rides (so it works signed out and in builds without cloud), solo rules from `RideSummary` and journeys. Equipped items that are locked or unknown fall back to the default.
- `src/core/wardrobe/secret.ts`: S-P-Q-R key matcher on the wardrobe page. iPhone has no hardware keyboard, so the same word typed into a hidden "inscribe" field (long-press the rider preview) works there. Roman items stay unlisted until found.
- The Wardrobe page, its own item in the sidebar after Coach (under More on the iPhone), wired into `RideAlong.tsx` and `TileMap.tsx` `kits()`. BRAND.md: the secret, and the ride-along kit rules. e2e spec.

## Verification for this phase
- `npm run check` green (tsc, eslint boundaries keep `src/core/wardrobe` pure, vitest).
- `npm run e2e` still passes: `Cyclist` without a look is unchanged, and the rider lab and journeys specs still run.
- Open `npm run dev:web` then `/wardrobe-lab.html`; every card renders in both themes and both 3D views with no console errors; the default-outfit card matches today's ride-along and 3D rider.
- Screenshot set delivered and reviewed with you before phase 2.
