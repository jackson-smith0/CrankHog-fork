# The iPhone app

CrankHog on the App Store is the phone web app inside a native iOS shell
([Capacitor](https://capacitorjs.com), MIT). It's the same code as the Mac
app's renderer, with one big difference from the web app: **it has native
Bluetooth** (CoreBluetooth, through `@capacitor-community/bluetooth-le`), so
an iPhone can drive a KICKR and read a heart-rate strap. Safari and the other iPhone browsers can't; [Bluefy](https://apps.apple.com/app/id1492822055), a browser that adds Web Bluetooth to WebKit, can run the web app with the trainer (see "The web app in Bluefy" below).

| | Mac app | iPhone app | Web app (Pages) |
|---|---|---|---|
| Trainer and sensors | Web Bluetooth | **CoreBluetooth** | Chrome or Edge on a computer, Chrome on Android, Bluefy on an iPhone or iPad (no Safari, Firefox or other iPhone browser) |
| Rides, workouts, journeys, history | yes | yes | yes |
| FIT files | `~/Documents/CrankHog/Rides` | Files → On My iPhone → CrankHog → Rides | downloads; in an iPhone browser, kept in the browser for 30 days and saved from the ride (Save FIT file) |
| Strava, Garmin Connect | yes | through the rider's CrankHog account | through the rider's CrankHog account |
| intervals.icu, Google Calendar, AI | yes | not yet (keys need a safe store) | no |
| Sync with your account (Settings → Account) | everything, keys and files included | rides, plans, settings; its own FIT files go up | rides, plans, settings |
| Ride moments (pictures) | yes | no (no window capture) | no |
| The Donald and Bibi | yes | hidden for now | yes |
| Demo mode (simulated trainer) | `CRANKHOG_SIM=1` | Devices → Try demo mode | Devices → Try demo mode |
| Devices | Mac | iPhone only (no iPad build yet) | any |

## How it fits together

- `capacitor.config.ts`: the app id (`io.github.raytfitzgerald.freegaz`), name, and the web build it wraps (`out/ios-web`).
- `src/renderer/src/platform/native.ts`: `isNative()` and the native helpers: saving files to the app's Documents folder (with the share sheet), opening links, and keeping the screen awake.
- `src/renderer/src/ble/native-bluetooth.ts`: the `BleTransport` on CoreBluetooth. `composition.ts` picks it when `isNative()`.
- `src/renderer/src/platform/web-shim.ts`: the browser bridge. In the iPhone app it saves files and opens links natively.
- `ios/`: the Xcode project, using Swift Package Manager (no CocoaPods). `ios/App/App/public` is the copied web build and is git-ignored.
- `scripts/make-icon.mjs` also writes the iOS icon (full bleed, no alpha). `scripts/ios-version.mjs` keeps the version in step with `package.json`.

## The web app in Bluefy

Bluefy adds `navigator.bluetooth` on top of CoreBluetooth, so the web app takes its usual Web Bluetooth path there; nothing keys on the browser's name. What such a browser may leave out has a fallback, each checked for:

- `src/renderer/src/ble/web-bluetooth.ts`: availability from `requestDevice` alone; `writeValue` where the response-specific writes are missing; services and characteristics asked for one by one (`KNOWN_CHARACTERISTICS` in `src/core/ble/uuids.ts`) where the no-argument lists are missing or fail; the chooser asked again by service alone if it rejects the name-prefix filter. `describeWebBluetooth()` puts what the browser has, and the fallbacks it needed, in bug reports.
- `src/renderer/src/platform/web-io.ts`: links open in this tab where the browser won't open a new one; saves use the share sheet; the wake lock is asked for again each time the page comes back.
- A ride's FIT file isn't downloaded in an iPhone browser (it may do nothing there, or replace the app mid-save). It stays in the browser's FIT stash (`fit-stash.ts`) for 30 days, and **Save FIT file** on the ride saves it.
- The Devices page sends riders in other iPhone browsers to Bluefy (`NoBluetoothNotice`, `src/core/support/bluefy.ts`).

None of this can be checked here without an iPhone, a trainer and Bluefy: before a release that touches it, pair a trainer and a strap in Bluefy and ride a few minutes of ERG.

## One-time setup (Ray)

1. **Install Xcode** from the Mac App Store, open it once, accept the licence, and install the iOS platform when it offers.
2. Run `sudo xcode-select -s /Applications/Xcode.app` so the command-line tools use it.
3. In **Xcode → Settings → Accounts**, sign in with the Apple ID on the developer account (team QD65LLT76Z). Xcode makes the iOS signing certificate and profiles itself, because the project uses automatic signing.

## Run it on your iPhone

```bash
npm run ios:sync
```

```bash
npm run ios:open
```

In Xcode, plug in the iPhone (or pick it over Wi-Fi), choose it as the run destination, and press ▶. The first time:
- iOS asks you to enable **Developer Mode**: Settings → Privacy & Security → Developer Mode.
- iOS asks you to trust the developer.
- CrankHog asks for Bluetooth on the first Pair.

The iOS Simulator runs the app but has no Bluetooth. Use the trainer on a real phone.

No trainer nearby? Go to **Devices → Try demo mode**, or tap **Try demo mode** on the ride screen. A simulated trainer and heart-rate strap stand in, and those rides are marked simulated, so they never upload or count. Leave it from the same card.

## Ship a build to the App Store

1. In [App Store Connect](https://appstoreconnect.apple.com), go to **Apps → +** and create the app:
   - **Name:** CrankHog
   - **Bundle ID:** `io.github.raytfitzgerald.freegaz`
   - **SKU:** `crankhog-ios`
   - **Primary language:** English (U.S.)
2. Build and upload:

```bash
npm run ios:release
```

   That rebuilds, syncs and bumps the build number. Then, in Xcode:
   - choose **Product → Archive**;
   - in the Organizer, click **Distribute App → App Store Connect → Upload**.
3. **TestFlight:** the build appears after processing (about 15 minutes). Install it on your phone with TestFlight and do a real ride before submitting.
4. Fill in the listing (below), choose the build, then **Submit for Review**.

### Screenshots

`docs/app-store/` holds five 1320 × 2868 PNGs, the 6.9" iPhone size Apple asks for: Home, the ride picker, Workouts, a workout mid-ride, and the big tiles. `docs/app-store/6.5-inch/` holds the same five at 1284 × 2778. Drag them in under **iPhone 6.9" Display** and **6.5" Display**. The app is iPhone-only, so no iPad screenshots are needed.

`npm run screenshots` retakes them, from the production web build in demo mode at 440 × 956 and 428 × 926 points × 3 (`tests/screenshots/app-store.spec.ts`). It also retakes the README tour from the Mac app. Run it whenever the interface moves on; the store will reject stale screenshots that no longer match the build.

### Notes for the reviewer

Paste this into **App Review Information → Notes**:

> CrankHog controls Bluetooth smart bike trainers (FTMS, e.g. Wahoo KICKR) and reads heart-rate straps. To try it without a trainer, open the Devices tab (More → Devices) and tap **Try demo mode**: a simulated trainer and heart-rate strap connect. Then tap **Ride → Workout**, pick any workout and tap **Ride it**. The workout plays, the coach rides alongside, and the journey map moves. No account or sign-in is needed. An optional account (Settings → Account, sign-in by emailed code) syncs the rider's own data between their devices; the app works the same without one, and Settings → Account → Delete my account deletes it.

### Listing

- **Subtitle:** The trainer app with no subscription
- **Category:** Health & Fitness (secondary: Sports)
- **Promotional text:** ERG workouts, FTP tests, real routes and journeys around the world, with coaches who will absolutely roast you. Free. No account, no subscription.
- **Description:**
  > CrankHog is a free indoor-cycling app for smart trainers. Pair your trainer and heart-rate strap over Bluetooth and ride:
  >
  > • ERG workouts that hold your watts, with a library of structured sessions and FTP tests that save your FTP
  > • Free rides in ERG, level or slope mode
  > • Journeys: ride from the Eiffel Tower, up the Stelvio, or across America, a few kilometres at a time, with a live map
  > • Real routes from your own GPX files
  > • Sixteen coaches, from calm to merciless, who ride beside you and say exactly what they think
  > • Every second recorded as a FIT file you own
  >
  > No account, no subscription, no ads. Your rides stay on your phone.
- **Keywords:** cycling,trainer,ERG,FTP,indoor,KICKR,workout,bike,smart trainer,zwift alternative
- **Support URL:** https://crankhog.app
- **Privacy policy URL:** required. A short page at https://crankhog.app/privacy (see the draft below).
- **Age rating:** 17+, for frequent or intense profanity and crude humour (the Unhinged coach setting and the rude workouts).
- **App Privacy:** with the optional account, no longer "Data Not Collected". Declare, all **linked to the user**, **not used for tracking**, purpose **App Functionality**:
  - Contact Info → Email Address (the sign-in);
  - Health & Fitness → Fitness (rides, workouts, heart rate);
  - User Content → Photos (the rider's and custom coaches' pictures) and Other User Content (plans, notes, coach chat);
  - Identifiers → User ID.
  Only riders who sign in send anything. Bug reports open a GitHub issue that the rider fills in and sends themselves.
- **Account deletion (5.1.1(v)):** Settings → Account → Delete my account deletes the account and its cloud copy from inside the app.
- **Export compliance:** the app uses only standard HTTPS, already declared in Info.plist (`ITSAppUsesNonExemptEncryption = NO`).

### Privacy policy draft

> CrankHog stores your rides, workouts, settings and profile on your device. If you choose to sign in to a CrankHog account, the same data is also stored in your account (hosted on Supabase) so it can sync between your devices; your email address is used only to sign you in. Keys and tokens you add on a Mac are stored encrypted. You can delete your account and everything in it from Settings → Account at any time. CrankHog has no analytics and no ads, and never sells or shares your data. Bluetooth is used only to connect to your trainer and sensors. If you choose to report a bug, the app opens a GitHub issue in your browser, and nothing is sent unless you submit it yourself.

### Review risks to decide before submitting

- **The parody personas:** hidden in the iPhone build for now (`src/renderer/src/coach/available.ts`). The Donald and Bibi are caricatures of real politicians, built from real photos, and guidelines 1.1.1 and 5.2 make that a review risk. A rider whose saved coach is one of them, from an old setting or a restored Mac backup, gets the Drill Sergeant. The Mac and web apps keep both.
- **Profanity** is fine at 17+.
- **Minimum functionality (4.2):** native Bluetooth trainer control and local FIT files make this more than a wrapped website, which is the usual reason web-shell apps get rejected.
- **Bluetooth usage text** is set in Info.plist (`NSBluetoothAlwaysUsageDescription`). Review checks that it explains why.
