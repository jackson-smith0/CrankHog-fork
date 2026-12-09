# CrankHog brand guidelines

CrankHog looks like a velodrome.
- **The boards:** pale boards in daylight, midnight blue under the lights.
- **The lines:** four painted lines round the track.
- **The numbers:** big, square numbers, like a timing board.

Everything here is in the code: the theme tokens in [`src/renderer/src/styles.css`](../src/renderer/src/styles.css), the brand constants and the wordmark in [`src/shared/brand.ts`](../src/shared/brand.ts), and the logo files in [`docs/brand/`](brand/). Change a value in both places at once.

## Principles

1. **Numbers first.** The ride screen is the product, and the numbers are the hero. Nothing decorative competes with a power figure.
2. **The track is the brand.** Blue, the four lanes, and a banked oval. Leave out gradients, glows, glass and neon.
3. **Straight talk; the jokes are the coaches'.** The app says plainly what's happening. The personas are allowed to be rude. The interface isn't.

## Logo

**The wordmark** is "CrankHog" in Saira ExtraBold Italic at 72 % width, outlined, over the **track lines**. These are the velodrome's four markings, top to bottom:

| Line | Colour | On the track |
|---|---|---|
| Stayers' line | Stayer Blue `#1e59cd` | the blue line high on the banking |
| Sprinters' line | Sprinter Red `#e0383b` | the red line |
| Measurement line | the wordmark's ink | the black line, 20 cm up, where the lap is measured |
| Côte d'Azur | Côte d'Azur `#77c3ff` | the pale blue band at the bottom of the track |

The stripes lean 12° to match the italics.

**Files** in `docs/brand/`:
- `crankhog-wordmark.svg`: navy, for light grounds.
- `crankhog-wordmark-night.svg`: chalk, for dark grounds.
- `crankhog-wordmark-white.svg`: all white, on Stayer Blue or a photo.
- `crankhog-icon.svg`: the app icon.
- `crankhog-mark.svg`: the track alone.

In the app, use the `Wordmark` and `TrackLines` components (`src/renderer/src/brand/Wordmark.tsx`). Their letters and measurement line follow the text colour.

**The icon** is the velodrome from above, on a Stayer Blue tile:
- white boards, with the lanes in order from the inside out: côte d'azur, measurement, sprinters', stayers';
- a darker blue infield;
- **nobody on it.** Sir Loin rode the top straight until 0.6.1. An empty track reads at 16 px and he did not, and the icon is the brand rather than the mascot. He keeps the velodrome on Home, where there is room for him.

`npm run icon` (`scripts/make-icon.mjs`) draws it, and writes the Mac icon, the
iOS app icon and the phone web app's icons from the one drawing.

**The wordmark is redrawn, never retyped.** `python3 scripts/make-wordmark.py`
sets "CrankHog" in Saira ExtraBold Italic at 72 % width from the bundled font,
writes the three SVGs and prints the `WORDMARK` block for `src/shared/brand.ts`.
It needs `pip install fonttools brotli`.

**Use:**
- Keep clear space equal to the height of the wordmark's "e" on every side.
- The smallest wordmark is 88 px wide (the sidebar uses 36 px of height); the smallest icon is 16 px.
- Don't recolour, stretch, outline, shadow or animate the wordmark.
- Don't set "CrankHog" in another typeface as a logo, and don't put the track lines under other words.

## Colour

### Brand constants

These are the same in both themes. The logo, the track lines, the icon and the brand's own moments use them. **UI states never do.**

| Name | Hex | Role |
|---|---|---|
| Stayer Blue | `#1e59cd` | The brand colour. The icon tile, the stayers' line, and the accent by day. |
| Côte d'Azur | `#77c3ff` | Its light partner. The track band, and the accent at night. |
| Sprinter Red | `#e0383b` | The sprinters' line only. Never an error, never a button. |
| Night | `#111d36` | The night theme's ground. The ink on Côte d'Azur. |
| Board | `#ebf1f7` | The light theme's ground. |
| Hog | `#e9a2ab` | Sir Loin's hide. With Hog Shade `#c8818d` and Tusk `#f4f1e6`, his only colours. |

### Theme tokens

There are two themes: **Night** (the default) and **Track day** (light). Every text token holds at least 4.5:1 against `bg`, `panel`, `panel-2` and `panel-3` in its theme.

| Token | Night | Track day | Use |
|---|---|---|---|
| `bg` | `#111d36` | `#ebf1f7` | The page. |
| `panel` | `#182740` | `#fcfeff` | Cards, the sidebar, tiles. |
| `panel-2` | `#1f2f49` | `#f2f6fb` | Inputs, secondary buttons, hovers. |
| `panel-3` | `#293a54` | `#e3eaf2` | The selected item, a pressed hover. |
| `line` | `#32425a` | `#d8e1e9` | Borders between surfaces. |
| `line-strong` | `#4c5d75` | `#aeb9c5` | Input borders, axes. |
| `ink` | `#eff4fa` | `#13213c` | Text and numbers. |
| `ink-dim` | `#bdccde` | `#44536c` | Secondary text, units. |
| `ink-faint` | `#9aadc4` | `#5a6a80` | Labels, hints, captions (lowest pair 5.0:1 at night, 4.55:1 by day). |
| `accent` | `#77c3ff` | `#1e59cd` | Anything you can press or that is selected; links; the focus ring. |
| `accent-dim` | `#4790d8` | `#1543a8` | The pressed primary button. |
| `on-accent` | `#111d36` | `#fcfeff` | Text on an `accent` fill (8.8:1 and 6.2:1). |
| `good` | `#6add88` | `#067132` | Success, a completed interval. |
| `warn` | `#fdc357` | `#9e5200` | Caution: a stale sensor, an unfinished ride. |
| `bad` | `#ff8a88` | `#be222a` | Errors and destructive actions. |
| `scrim` | 64 % night | 50 % navy | Behind a dialog. |

**Rules:**
- **The accent means "you can act here".** Never use it for decoration or emphasis in running text.
- **Status colours always come with an icon and a word.** Green and red are never the only difference.
- **Text wears text tokens.** A value, label or legend is `ink`, `ink-dim` or `ink-faint`, never a series or zone colour. The colour goes on a mark beside it, like the short tick before a HUD label.
- **The mini-HUD always uses Night,** whatever the app's theme, because it floats over video.

### Data colours

Each theme has its own steps, checked with the dataviz validator: colour-blind separation, normal-vision separation, and contrast against both chart panels.

- **Power zones (Coggan Z1–Z7):** grey, blue, green, yellow, orange, red, purple.
  - Night: `#7f8a99 #2997fe #37b858 #ead33f #e88826 #f23c4f #a26ad5`.
  - Track day: `#848d98 #1f6fca #399d57 #cbae31 #bb7234 #c01323 #8652b9`.
  - Z1 is neutral by design. Z4 is a bright true yellow, so colour-blind riders can tell it from Z5.
  - Zones are always labelled and drawn at their height.
- **Series (power, HR, cadence, speed, W′bal):**
  - Night: `#cf8020 #dc374f #348dd7 #2f9e71 #8c69c5`.
  - Track day: `#c3760a #c23246 #1274bd #0c8a5e #7347af`.
  - One metric per chart.
- **Route grade:** a single-hue ramp in six classes, always with a legend and the grade as a number. Steeper is brighter at night and darker by day.

## Typography

| Face | Use | Setting |
|---|---|---|
| **Saira** (variable) | Headings, labels, and every number on the HUD | Width 80 % (`font-display`), tabular figures on. Weights 600–700; 800 italic is reserved for the wordmark. |
| **Atkinson Hyperlegible Next** (variable) | Everything you read: settings, hints, notes, coach lines | 400 body, 600 buttons, 700 emphasis. |
| System mono | Workout text mode, file paths | `font-mono`. |

Why these two:
- **Saira's square counters read like race numbers.** They stay legible from a label up to 6 rem on the ride screen.
- **Atkinson Hyperlegible was drawn for low vision.** Its letters stay distinct (Il1, O0, rn/m) when you're reading at 180 bpm.

Both are under the SIL Open Font License 1.1. They're bundled, so the app looks the same offline, and they're credited in Settings → About.

**Scale:**

| Role | Face | Size | Notes |
|---|---|---|---|
| HUD hero | Saira 600 | 4.5–6 rem (`text-7xl`, `text-8xl`) | Tabular; the unit in `ink-dim` at about a third of the size. |
| HUD value | Saira 600 | 1.875–3.75 rem | Tabular. |
| Page title | Saira 600–700 | 1.5 rem; 1.875 rem on Home | `font-display text-2xl font-semibold`. |
| Section title | Saira 600 | 1.125 rem | `font-display text-lg font-semibold`. |
| Label | Saira 600 | 0.6875 rem | The `eyebrow` utility: 88 % width, uppercase, +0.09em tracking. |
| Body | Atkinson 400 | 0.875 rem | Line height 1.5. |
| Small / caption | Atkinson 400 | 0.75–0.8125 rem | `ink-dim` or `ink-faint`. |
| Button | Atkinson 600 | 0.75–1 rem | |

**Numbers:**
- Always digits.
- Tabular wherever they update or line up.
- A space before the unit: `250 W`, `92 rpm`, `142 bpm`, `12 %`, `3.2 W/kg`.
- Durations as `m:ss` or `h:mm:ss`.
- Sets with ×: `5 × 4:00`. Ranges with an en dash: `Z2–Z3`.

## Shape, space and depth

- **Radii are tight** (an instrument panel, not a phone game):
  - 3 px `rounded-sm` for small tags, 4 px `rounded` for chips;
  - 5 px `rounded-md` for small controls;
  - 6 px `rounded-lg` for buttons, inputs and nav items;
  - 8 px `rounded-xl` for inner cards and toasts;
  - 10 px `rounded-2xl` for cards, tiles, banners and dialogs;
  - full round only for pills, dots and switches.
- **Spacing** is on a 4 px grid (Tailwind's scale). A card's padding is 16–20 px.
- **Surfaces separate by tone and a 1 px `line`,** not by shadow. Shadows (Tailwind's own `shadow`, `shadow-xl`, `shadow-2xl`) are only for things that float: tooltips, toasts, dialogs.
- **The focus ring** is 2 px of `accent` with a 2 px offset. It's at least 5:1 on every surface in both themes.

## Iconography

- **Icons are Lucide,** at 16 px in dense UI and 20 px in banners, with the default 2 px stroke, in the text colour.
- **Colour an icon** with `accent` when it's an active or pressable state, or with a status colour when it sits beside its word.
- **No emoji** in the interface. The coaches don't use them either.

## Motion

- **Short and purposeful:**
  - 120–150 ms for hover and press;
  - 200 ms for things arriving;
  - ease-out.
- **Bibi and The Donald are the only characters that move.** They ride in, wiggle while talking and ride off.
- **Reduce Motion stops all of it.** With macOS's Reduce Motion on, the caricatures stand still and nothing slides.

## Voice and writing

The app talks like a good mechanic: specific, calm and brief. The coaches are the ones with personalities.

- **Sentence case everywhere:** titles, buttons, menus, labels. Proper nouns keep their own case: CrankHog, KICKR, Strava, W′bal.
- **"You" for the rider.** The app never says "I" or "we"; only the coaches do.
- **Buttons start with a verb and name the thing:** "Start ride", "Save workout", "Connect trainer", "Delete ride".
- **Errors say what happened and what to do next,** without apologising: "The trainer didn't answer. Check it's awake and not held by Zwift or the Wahoo app, then try again."
- **Empty states say what will appear and how to add the first one.**
- **No exclamation marks or emoji in the interface,** and no hype words (amazing, seamless, powerful). A little dry wit is fine in headings, like "Ready to suffer?". Keep it out of instructions and errors.

## Sir Loin

The hog. He is the mascot, and the only character the *app* owns — the coaches
belong to themselves.

**Who he is.** Faster than you, and not smug about it, because being smug would
mean he had noticed. He has no FTP and has never been tested.

**Where he appears:**
- **The Home velodrome,** up on the stayers' line, every week. On a week with no
  rides of your own he has the whole track to himself and your coach shouts
  about it (`src/core/home/rival.ts`).
- **The road ahead on a route,** every minute or two of moving time, doing one
  of eleven stunts (`HogFlyby`). When it happens is `src/core/mascot/hog.ts`;
  what he does is `src/core/mascot/stunts.ts`.
- **Racing you, the whole ride.** `src/core/mascot/race.ts` gives him a pace
  that wanders either side of your FTP, so the lead changes hands. He can't get
  more than 450 m clear (past that he stops and waits, visibly) and he can't be
  dropped for good (he chases, and he's quicker when he's cross). The gap reads
  out over the road ahead, and he rides into the Pixel Road whenever the race
  comes back within 70 m.
- **Cranked, on Home.** His secret (the Wardrobe has the other): click him on the velodrome and he laps
  faster, keep clicking and he winds up into a blur, and then the two wolves
  come out (`src/core/mascot/crank.ts`, `TwoWolves`). Stop and he winds back
  down. Not in the iPhone build, because the picture is a photo of a real
  person. Don't put it in What's new or the README; it's meant to be found.
  Its sister on the Pixel Road, smoking a billboard's boar until the pulled
  pork comes out, is never about him (see "The Pixel Road").

He is **not** on the app icon. He was until 0.6.1, on the top straight; at 16 px
he turned to mush and the track reads better on its own.

**The stunts** read the road and the rider, and one rule wins (`stuntWeights`):
being a long way up the road beats a steep gradient, because him having a nap
while he waits is the better joke.

| He does | When |
|---|---|
| `grind` | a wall |
| `tuck` | a descent |
| `cheer`, `draft` | you're over FTP |
| `nap`, `sign`, `picnic` | you're soft pedalling, or he's miles clear |
| `sprint` | he's been dropped, or it's a descent |
| `cruise`, `wheelie`, `tumble` | nothing in particular |

Stunts come in two kinds. **Passing** ones put him on a bike and move him left to
right, past you; they reuse the little `Cyclist` under a transform, so a
wheelie is the whole bike rotated about its rear hub and there is still only one
bike in the codebase. **Roadside** ones are things you ride past, so they drift
the other way, and they're drawn in `HogRider`.

**Drawing him.** `src/renderer/src/brand/hog/`: `HogHead` is a head round
(0, 0) at radius 12, so it drops into anything that takes a head — including the
stunts' `Cyclist`, which is how he gets a bike and pedalling legs for free. On
the Pixel Road he is a sprite instead, drawn in core (see below).

**Rules:**
- **His colours are fixed in both themes,** like the logo: Hog `#e9a2ab`, its
  shade `#c8818d`, Tusk `#f4f1e6`. His outline is **Night**, never `ink` — an
  outline that flipped with the theme would vanish into the tusks at night.
- **The tusks are the silhouette.** Keep them clear of the snout, or at small
  sizes they read as one white smear.
- **He is never the subject of a joke about a body, a weight or what he's made
  of.** He is an athlete who happens to be a pig. No bacon, no ham, no dinner.
  There's a test.
- **He moves only when motion is welcome.** Reduce Motion stops the stunt
  animations (the line still arrives, as a status message), and the Pixel Road
  holds him still with the rest of the scene.
- **He never competes with a number.** The race reads out as a line of text over
  the elevation strip, not as a tile in the metrics grid. The ride screen is
  still the product.

## The Pixel Road

The ride screen's 2D view, the one place in the app that draws a world rather
than measuring one: the ride as a 16-bit side-scroller (`src/core/pixel-road/`).
It replaced the quiet, token-drawn ride-along in December 2026. It is the one
place the app is allowed to play, and it says so by looking like a game, not
like CrankHog's instrument panel. These are its rules.

- **Full colour, on purpose.** Each of the five biomes (meadow, mountains,
  canyon, coast, city) has its own hand-picked palette of about 32 colours, by
  day and by night, kept in `palettes.ts`. Nothing outside the scene borrows
  them: the panel, its tabs and its type are ordinary theme tokens.
- **Sir Loin is still the only pink thing.** No scenery colour sits in his rose
  (a test checks every palette, by day, by night and under cloud). His pixel
  self keeps his marks: the cap in the accent with the track's red and white
  stripes, the flat lid, a monocle glint, a tusk up in clear air that never
  touches the snout, and a Night outline.
- **No people but the cast.** The tram is empty; the city has lit windows, not
  passers-by. A friend's ghost, when you race one, is the rider's sprite in
  colourless greys, see-through, never a face or a name in the scene. The coach wears a jersey in their own hue, kept clear of his rose
  and magenta (a test checks every coach), never a pixelated face.
- **Billboards are the one place a picture of anyone else goes,** besides a
  friend's ghost, which is only the rider's own sprite in faceless grey (December
  2026, Ray's idea: the hog riders, as a city screensaver hides posters in its
  skyline). Now and then a board stands back in the tree line
  (`billboards.ts`, pictures in `billboard-art.ts`): mostly a biker on a wild
  boar at a gas station, in the limelight, and a few boards that are only
  words and only turn up in their own place or time. They are original pixel
  art, never the meme photos or anyone's sticker or shirt design, and the
  boars are wild, so brown and black, never his rose (a test checks every
  board). Their lamps after dark are steady; only the smoke from the pipes
  moves, and it stops under Reduce Motion. **Smoke a hog** (Ray's call,
  December 2026): click the boar on a hog rider's board and its pipes pour
  more smoke, and a quick run of clicks fills the board and the pulled pork
  meme comes out: the whole app ripples away like water and the picture comes
  up through it (`smoker.ts`, `PulledPork`; nothing ripples under Reduce
  Motion). It is the one pork joke in the app, so it is
  only ever the boards' wild boars, never Sir Loin, and it only happens where
  the joke boards are. Riders rarely have a hand free mid-ride, so there are
  two ways in off the bike: before recording, the ride screen's road is lined
  with hog riders' boards (one at the start, then one every 120 m, nothing
  else), and asking its own question,
  "pulled pork?", in the coach chat or a workout or route search plays it
  instead (it never goes to the coach). The joke boards are left off the
  iPhone build, and they and where they turn up stay out of What's new and
  the README: they're meant to be found.
- **Nothing flashes.** No lightning, no blinking lamps or antenna lights; the
  lighthouse sweeps a slow beam. Weather fades over 20 seconds and a sunset over
  four minutes.
- **Day or night is the rider's own.** After sunset where they are (the main city
  of their time zone), every biome is under the moon.
- **Scenery that lies about the ride would be worse than no scenery.** On a
  ride with a real grade (a route, a journey on real terrain, SIM mode) the
  road is the ride's own: it follows the grade, squeezed to fit the scene,
  and never draws a climb where the grade box says descent, or a descent on a
  climb (`relief.ts`; a test checks a whole rolling profile). Only a ride with
  no grade at all gets the made-up hills, which tilt and stand the riders and
  never touch the trainer. Distance boards count the ride's real distance, in
  the rider's units.
- **The metrics float in boxes** in the sky, clear of the riders (a layout test
  proves it at every size). They are solid `panel` boxes in theme tokens, like
  the rest of the ride screen: no glass, no drop shadow. The watts box takes its
  power zone's colour as a solid tint and an edge; the number stays in ink and
  the zone is named beside it.
- **The coach talks in a speech bubble** over their sprite, drawn like a
  16-bit game's: a square `panel` box, a notched two-pixel `ink` outline and a
  stepped tail. Workout cues, notices and safety prompts
  stay in the cue banner, and so do a caricature coach's lines, which they say
  there with their own talking head.
- **Reduce Motion holds the scene still.** The camera stops where it is: the
  road, scenery and clouds don't scroll, the distance boards go (a board
  standing still would soon say the wrong distance), and a real grade's road
  lies flat rather than move. The riders, the numbers, the sky, daylight and
  weather still update, once a second. It draws nothing at all while nobody can
  see the window.

## The rider's wardrobe

What the rider wears on the road, chosen on the Wardrobe page: a helmet, a
jersey, pants and a bike (`src/core/wardrobe/`). One look, drawn by both
riders, so a choice is the same on the Pixel Road (`sprites-wardrobe.ts`) and
in 3D (`rider/wardrobe/`).

- **The default is the rider the Pixel Road always drew:** Stayer Blue jersey,
  navy bibs, a white helmet with a côte d'azur stripe, the pale road bike. In
  it, the sprite is pixel for pixel what it was (a test checks).
- **Kit colours are the riders', not the interface's.** Items carry their own
  colours in both themes, like the Pixel Road's palettes. Everything around them
  on the page (tiles, tabs, the lock, the progress line) is theme tokens.
- **No pink.** Sir Loin is still the only pink thing on the road; a test checks
  every item. No national flags, and not the world champion's rainbow bands.
- **Earned by riding, never bought.** Items open from the rider's own real
  rides (time, distance, achievements, the monthly goals, a few challenges);
  simulated rides never count. A locked tile says how to earn it, and how far
  along the rider is, in their units. The ride that opens something says so on
  its saved card, and the nav counts what the rider hasn't looked at.
- **The second secret.** Type SPQR on the Wardrobe page (or, on the iPhone, long
  press the rider and inscribe it) and the Roman set comes out: a full-face
  crested helm, a bronze cuirass and cape, a red skirt over bronze greaves, and
  a road bike in disguise as a war chariot. It isn't listed until it's found.
  Like Crank, keep it out of What's new and the README.

## The trophy case

The medals riders earn are the Pixel Road's second exception: drawn 16-bit
pixel art, not theme tokens (`src/core/awards/medal-art.ts`, checked by
`medal-art.test.ts`). Each is a ribbon over a round disc with a milled rim, in
its tier's metal, with a 12-pixel motif in the middle. The motifs are a few
rows of ASCII each, so a change to one is easy to review.

- **Their own metal palette.** Bronze, silver and gold, one blue ribbon and a
  small set of motif inks, kept in `medal-art.ts`. Everything around a medal
  (the card, the award's name, its tier, the progress to the next one) is
  ordinary theme tokens.
- **Nothing in Sir Loin's rose but Sir Loin.** No medal colour sits in his
  rose or the coach's magenta (the same rules the Pixel Road's palettes pass).
  His own colours, Hog, Hog Shade, Tusk and his Night outline, appear only on
  the hog medal and on the hog tier, which is gold with his head on its
  shoulder: heavy lids, and a tusk each side clear of the snout.
- **Locked is grey.** An award not yet earned is a flat grey silhouette of its
  medal. A secret one shows a question mark until it's earned.
- **A journey's medal is its route.** The route motif draws the journey's own
  outline, green at the start and red at the end; without one it shows a
  winding road.
- **Whole pixels.** The art is 24 × 28; `Medal` draws it as one crisp-edged
  SVG, 48 px wide (2×) unless asked for another size.

## Imagery

- **No stock photos, no illustrations of people, no generated art.** The interface is type, numbers and charts. The Pixel Road is drawn, not photographic, and has no people in it — the only figures are the coaches, the rider and the hog, a friend's ghost when you race one (the rider's own sprite in faceless grey), and the drawn bikers on its billboards.
- **The exceptions are Sir Loin,** who is drawn, **and Bibi and The Donald:** photo heads on a cartoon bike.
  - Only public-domain or openly licensed photos, approved file by file.
  - Cut to the head, never distorted.
  - Credited in `src/renderer/src/coach/toon/heads/ATTRIBUTION.md`.

## Accessibility checklist

- **Contrast:** text at least 4.5:1 on its ground in both themes; borders, focus rings and meaningful icons at least 3:1.
- **Colour is never the only signal:** zones have labels, statuses have words, series have names.
- **Numbers don't jitter:** tabular figures.
- **Motion respects Reduce Motion.**
