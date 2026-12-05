# Pixel Road: design

## Context

Ray's 3D ride view (upstream raytfitzgerald/CrankHog PR 97) puts the rider on a real road in three.js. The rider asked for a second, playful option: a side-on, 16-bit pixel world in the spirit of a console platformer, where your rider pedals through endless, randomly generated roads and biomes. No borrowed motifs from any particular game.

The look was settled on a live mockup before any app code (three rounds: era and palette, then city and weather, then night and the metric boxes). This document records what was decided, so the build can be planned and reviewed against it.

## Update, 5 December 2026: it replaces the 2D ride-along

At the rider's request the Pixel Road is now the ride screen's only 2D view: the old flat ride-along (`RideAlong.tsx`, `Scenery.tsx`, `KmBoard.tsx`, Sir Loin's verge trot) is gone. It takes over the stored value `journeys.view` `'road'`, so the separate `journeys.pixel` flag described below was dropped before it shipped. The coach's lines moved into a 16-bit speech bubble over their sprite; caricature coaches keep saying theirs in the cue banner with their talking heads.

## Decisions with the rider

- **16-bit.** 216 art pixels tall, integer-scaled with `image-rendering: pixelated`. About 32 colours per biome, dithered sky bands, six parallax layers (sky, far range, mid range, tree line, roadside, foreground). Outlined sprites about 42 px tall, 8 pedal frames.
- **Full colour.** A deliberate exception to BRAND.md's ride-along rule (scenery in three muted tokens, Sir Loin the only pink thing). BRAND.md gets a scoped "The Pixel Road" section. The app's chrome around the view still follows the brand.
- **Five biomes**: meadow (farmland, hedgerows, a barn), mountains (snow peaks, pines, a cabin), canyon (mesas, banded buttes, saguaros, tumbleweed), coast (clifftop, sea, lighthouse, in golden light by day) and city (skyline, mid-rise blocks, an empty tram on a viaduct, a truss bridge over a river, street lamps). Each ride chains them from a seed, a few kilometres each, with a dithered blend.
- **Random weather**: clear, cloudy, rain, fog, snow, dust. Snow only in the mountains and the city (elsewhere it falls as rain); dust only in the canyon. Spells of 3 to 8 minutes, fading over 20 s; every ride starts clear. Cloud is a palette shift toward grey. Fog thickens with distance.
- **Day or night from the real clock.** After today's sunset and before sunrise, computed for the main city of the rider's time zone (no location permission), every biome is at night: moon and stars, lit windows, street lamps, the lighthouse beam, moonlight on water, a front and rear light on the bikes. By day every biome has its sun. A sunset or sunrise during a ride fades over about four minutes (two either side of the moment), checked every few seconds so it steps through the palette rather than jumping.
- **Hills are just for looks.** The road always rolls with the generated world; the view never touches the trainer. The metrics show the ride's real grade; the drawn slope only drives the riders' tilt and standing pose.
- **Metrics as floating boxes** in the sky: rounded, separate, solid panel boxes in theme tokens (after review: no glass, no drop shadow). They never overlap the riders, which a pure layout function and an exhaustive test guarantee. The watts box takes the colour of the rider's Coggan power zone (the theme's zone steps), with the number in ink and the zone named beside it.
- **The rest of the ride page is unchanged.** Pixel Road is a tab in the panel at the top (first beside the old ride-along, Map and 3D; since 5 December, in its place). The tiles, workout chart, HUD grid and controls below stay as they are.

## Approaches considered

For where the hills come from:

1. **Copy the ride**: draw the ride's own gradient; flat on free rides and ERG. Honest, but most rides would be flat.
2. **The world as a course**: the generated hills become a SIM course the trainer plays, as an imported route does. A new ride type and trainer control.
3. **Hills for looks** (chosen): the road always rolls; the trainer is never touched. The cost is a visible slope you don't feel, so the grade shown in the boxes is always the real one.

For drawing: a Canvas 2D port of the mockup, a game library, or a **software rasterizer in core** writing palette indices into a typed array (chosen). The last keeps every drawing rule (outline pass, tusk clear of snout, HUD clearance, determinism) testable in vitest without a DOM, and adds no dependency.

## Calls made in the build (rider can override)

- Fixed rider look (Stayer Blue jersey) for now.
- The coach's jersey comes from the persona's hue; no pixelated photo faces of real people.
- No lightning and no blinking lights, for photosensitivity. Reduce Motion freezes the scene to a still that updates once a second.
- The choice of tab is stored as a new `journeys.pixel` boolean, not a new value of `journeys.view`: settings are validated in main and synced across devices, and older builds would reject an unknown enum value (and reset all settings on a downgrade). Zod strips the unknown key, so older builds ignore it.
- The camera follows the ride's real distance, so the kilometre boards are true. The world is a pure function of (seed, distance); the seed comes from the ride id.

## Left to the builder

Exact prop shapes and per-biome tuning, the city bridge's spacing, particle counts, and the frame budget (target under 4 ms at 640 px wide, 30 fps cap, paused when the window is hidden).
