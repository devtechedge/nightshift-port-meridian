# NIGHTSHIFT: PORT MERIDIAN  -  Audio

Fully synthesised Web Audio for NIGHTSHIFT: PORT MERIDIAN. No sample files, no
downloads, no external libraries, no network requests and no lyrics. Every sound in
the game is generated from oscillators, filtered noise and a procedural score at
runtime.

| File | Purpose |
| --- | --- |
| [`src/audio/audio.ts`](../src/audio/audio.ts) | Public API, engine-character/mixer/siren helpers, continuous and one-shot synthesis, procedural music engine, lifecycle |
| [`src/audio/index.ts`](../src/audio/index.ts) | Convenience barrel re-exporting the public API from `audio.ts` |
| [`src/audio/score.ts`](../src/audio/score.ts) | Four original score definitions (`menu`, `garage`, `race`, `results`) and the `midiToHz` helper |
| [`tests/unit/audio.test.ts`](../tests/unit/audio.test.ts) | Vitest coverage of all pure helpers, profile coverage of all 24 cars, and a fake-Web-Audio lifecycle/wiring suite |
| [`data/cars.json`](../data/cars.json) | Canonical, read-only source of car identity and engine metadata |

---

## 1. Public API

Everything below is exported from `src/audio/audio.ts` (runtime exports:
`GameAudio`, `engineProfileFor`, `engineFrequency`, `mixerGains`, `sirenGain`).

### Types

```ts
export interface AudioMix { master: number; music: number; engine: number; tyres: number; effects: number; }
export type MusicMode = "menu" | "garage" | "race" | "results" | "off";
export interface EngineUpdate {
  rpm: number; redline: number; throttle: number; gear: number; speedKmh: number;
  nitroActive: boolean; carId: string; driftSlip: number; onKerb: boolean; wet: boolean;
  sirenActive: boolean; sirenDistance: number | null; // metres, null = not present
}
export interface EngineProfile {
  cylinders: number; firingFrequencyHz: number; baseTimbreHz: number;
  whineHz: number; exhaustNoise: number; label: string;
}
```

### `GameAudio`

| Member | Behaviour |
| --- | --- |
| `constructor()` | Pure setup only. Does **not** reference `AudioContext`, `window` or any Web Audio node. |
| `get isUnlocked(): boolean` | `true` after a successful `unlock()` while the context exists and the object is not disposed. |
| `unlock(): Promise<boolean>` | Creates and resumes the `AudioContext` (or `webkitAudioContext`) on the first user gesture. Idempotent and concurrency-safe (one shared in-flight promise). Resolves `false` when Web Audio is unavailable, the context cannot be built, the browser refuses to resume, or after `dispose()`. Never rejects. |
| `setMix(mix: Partial<AudioMix>): void` | Merges finite values, clamps each to `0..1`, ignores unknown keys and non-finite numbers. Applies smoothly if unlocked. |
| `getMix(): AudioMix` | Returns a defensive copy of the stored mix. |
| `setEngineCharacter(carId: string): void` | Looks up the car in `data/cars.json`, derives its profile and stores it. Unknown ids fall back to a 300 hp sports prototype instead of throwing. Safe before unlock. |
| `update(dt: number, state: EngineUpdate \| null): void` | Drives every continuous layer. `null` = not in a race: car layers fade out, music returns to its non-race level. `dt` is clamped to `0..0.25`. Unknown/invalid values are sanitised. Never throws. |
| `playNitro(): void` | Short rising/falling band-passed noise whoosh with a tail. |
| `playCollision(intensity: number): void` | `0..1` intensity-scaled thump, knock and crunch. `0` is silent. |
| `playGearShift(direction: 1 \| -1): void` | Directional mechanical blip. 35 ms de-duplication window. Also triggered automatically when `state.gear` changes in `update()`. |
| `playCountdownBeep(final?: boolean): void` | Normal beep: 680 Hz, 0.11 s. Final: 1040 Hz, 0.34 s, with extra low body. If `final` is omitted, every fourth beep is automatically final. |
| `playFinish(success: boolean): void` | Ascending C5–E5–G5–C6 stinger on success; falling A4–F4–D4–A3 stinger on failure. |
| `playUiClick(): void` | Very short, soft 1050 Hz click. |
| `playUiConfirm(): void` | Two-note rising 740 → 987.77 Hz confirmation. |
| `playReward(): void` | E5–G#5–B5–E6 bell-like chime with octave sparkle. |
| `setMusicMode(mode: MusicMode): void` | Starts/stops the look-ahead score scheduler. Safe before unlock: the desired mode is remembered and starts on unlock. Invalid runtime values become `"off"`. |
| `setMuted(muted: boolean): void` | Mutes via the master gain only; `getMix()` keeps the user's fader values. |
| `stopAll(): void` | Sets music to `"off"`, fades layers/buses/master to silence, stops scheduled voices, and restores the master after the fade. Idempotent. |
| `dispose(): void` | Stops voices, clears timers, closes the `AudioContext`, and makes every later call a safe no-op. Idempotent. |

No audio function ever throws into the game loop: the public body of each method is
guarded, the scheduler callback is guarded, and `stopAll()`/`dispose()` tolerate
already-stopped nodes and browsers that lack a method.

### Default mix

```ts
{ master: 0.85, music: 0.55, engine: 0.8, tyres: 0.7, effects: 0.85 }
```

Settings are deliberately **not** persisted. The game owns persistence for
`SettingsState.audio`; this module only applies what `setMix()`/`setMuted()` receive.

---

## 2. Architecture

```
 data/cars.json ──► engineProfileFor(car) ──► EngineProfile
                                                { cylinders, firingFrequencyHz, baseTimbreHz,
                                                  whineHz, exhaustNoise, label }
                                                        │
 GameAudio.update(dt, state) ──► continuous layers ──► engine / tyres / effects buses ─┐
 GameAudio.play*() ───────────► one-shot voices ──────► effects bus ────────────────────┤
 setMusicMode(mode) ──────────► score scheduler ─────► music bus ──────────────────────┤
   (25 ms timer + update() look-ahead)                                                 ▼
                                                     bus gains ──► masterGain ──► AudioContext.destination
```

### Lazy lifecycle

- Importing the module and constructing `GameAudio` only initialises plain fields and
  calls the pure `engineProfileFor()` helper. No `AudioContext` is created and no
  source is started.
- The first `unlock()` chooses `globalThis.AudioContext`, falling back to
  `globalThis.webkitAudioContext`. It builds the bus graph, creates the continuous
  layers (all at gain 0), resumes a suspended context and starts the score scheduler
  if a mode was requested earlier.
- If no constructor exists, `unlock()` resolves `false`; every method remains a
  no-op.
- `dispose()` marks the instance disposed, stops tracked voices, clears both timers
  and calls `close()` once. Later `unlock()` calls resolve `false` without creating a
  new context.
- Timer handles are `unref()`-ed when the host supports it (Node/Vitest), so a
  background music scheduler never keeps a test process alive.

### Graph built on unlock

| Layer | Nodes | Destination |
| --- | --- | --- |
| Engine tone | 3 oscillators (fundamental, body, 2nd harmonic) → individual gains → low-pass filter → engine sum | engine bus |
| Engine whine | 1 oscillator → gain → engine sum | engine bus |
| Exhaust noise | looping white-noise buffer → band-pass → gain → engine sum | engine bus |
| Tyre squeal | looping noise → band-pass (2200 Hz, Q 5.5) → gain | tyres bus |
| Wind | looping noise → band-pass (900 Hz) → gain | effects bus |
| Road | looping noise → low-pass (180 Hz) → gain | effects bus |
| Rain | looping noise → band-pass (3200 Hz) → gain | effects bus |
| Nitro hiss | looping noise → band-pass (1600 Hz) → gain | effects bus |
| Kerb rumble | looping noise → low-pass (170 Hz) → gain | effects bus |
| Siren | square oscillator + sawtooth oscillator → band-pass (1200 Hz) → gain → optional `StereoPannerNode` | effects bus |
| Music | scheduler-created oscillators / noise voices → low-pass filters → envelope gains | music bus |
| One-shots | short-lived oscillator/noise voices → envelope gains | effects bus |

The noise buffer is two seconds of uniform random white noise generated at the
context's sample rate. It is shared by all noise layers.

---

## 3. Bus layout and mixer

```
            ┌───────── masterGain (mix.master) ─────────► destination
 music ─────┤
 engine ────┤
 tyres ─────┤
 effects ───┘
```

- **masterGain** applies `mix.master` (or `0` while muted).
- **music** carries all score voices, including pads, bass, arpeggio, kick and hats.
- **engine** carries the three tone oscillators, the whine oscillator and the exhaust
  noise.
- **tyres** carries only the tyre-squeal band-passed noise.
- **effects** carries wind/road, rain, nitro hiss, kerb rumble, siren and every
  one-shot (UI, collisions, countdown, finish, rewards).

### `mixerGains(mix, { raceActive })`

Returns the effective 0..1 gain for each bus, **including** the master fader. It is
the pure reference law used by tests and the docs. `GameAudio` splits the same maths
across the graph: `masterGain` applies `mix.master`, and the bus nodes receive
`mixerGains({ ...mix, master: 1 }, { raceActive })`, so the product is identical to
`mixerGains(mix, ...)` without applying the master twice.

```
clamped faders: master, music, engine, tyres, effects ∈ [0, 1]

raceActive = false:
  music   = music
  engine  = 0
  tyres   = 0
  effects = effects

raceActive = true:
  engine  = engine
  tyres   = tyres
  effects = effects
  music   = music × 0.30
  if min(engine, tyres, effects) > 0:
    music = min(music, 0.75 × min(engine, tyres, effects))

result[bus] = master × busGain
```

Consequences:

- Outside a race, engine and tyres are silent and music runs at its fader value.
- During a race, music is ducked to 30 % and is additionally capped at 75 % of the
  quietest of engine/tyres/effects, so engine, tyres and impacts always sit above
  the score whenever those buses are audible.
- With the default mix in a race, the effective (master-included) gains are
  approximately: engine `0.680`, tyres `0.595`, effects `0.723`, music `0.140`.
- A master of `0` returns all zero. Out-of-range and non-finite faders are treated as
  `0`/clamped to `0..1`.
- `setMuted(true)` sets the master node to `0` without changing `getMix()`.

`stopAll()` fades continuous layers with a 12 ms time constant, music with 10 ms,
and the master with 15 ms; sources are told to stop at `now + 0.07 s`, the music
mode is set to `"off"`, and a 110 ms timer restores the master fader so later UI
sounds work again.

---

## 4. Pure helpers

### `engineProfileFor(car)`

Input fields used: `id`, `bodyStyle`, `drivetrain`, `redlineRpm`, `powerHp`.
Invalid `redlineRpm`/`powerHp` fall back to `7000`/`200`; unknown body styles become
a generic prototype engine. Output is deterministic.

| `bodyStyle` | Cylinders | Label family | Base timbre anchor | Exhaust tendency |
| --- | ---: | --- | ---: | ---: |
| `ev` | 0 | High-voltage electric whine | 420 (rises with power/redline) | 0.03 |
| `hatch` | 4 | Buzzy inline-4 hatch | 190 | 0.38 + power term |
| `sports` | 4 (`powerHp < 500`), 6 (`≥ 500`) | High-revving flat-4 coupe / Screaming flat-6 coupe | 178 / 224 | 0.48 + power term |
| `tuner` | 6 | Razor-sharp inline-6 tuner | 205 | 0.56 + power term |
| `muscle` | 8 | Thumping V8 muscle | 64 | 0.72 + power term |
| `sedan` | 6 | Smooth inline-6 saloon | 112 | 0.32 + power term |
| `gt` | 8 | Sonorous V8 grand tourer | 88 | 0.46 + power term |
| `supercar` | 12 for V12 names, otherwise 8 | Howling V12 supercar / Flat-plane V8 supercar | 148 / 132 | 0.60 + power term |
| `hypercar` | 12 for V12 names, otherwise 8 | Hybrid V12 hypercar / Hybrid V8 hypercar | 168 / 152 | 0.60 + power term |

V12 identification uses the car `id` pattern `/veyra|corsa|merlino|v12/i`, with a
data-derived redline backstop for synthetic callers (`redlineRpm >= 8800` for
supercars, `>= 9100` for hypercars). This marks `veyra-corsa` (Corsa V12) and
`veyra-merlino` (Merlino, hybrid V12) as V12s, while
`marinelli-tessa`/`marinelli-tessa-stradale` remain V8 supercars and
`aurelis-nerva` remains a hybrid V8 hypercar, matching their descriptions in
`data/cars.json`. The slowest V12 here revs to 8 800/9 200 rpm; the fastest V8
supercar/hypercar revs to 8 600/9 000 rpm, so the backstop does not reclassify any
current car.

Derived numbers:

- **ICE firing frequency at redline:** `(redlineRpm / 60) × (cylinders / 2)` (four-stroke).
- **EV firing carrier at redline:** `1200 + redlineRpm × 0.08` (there is no combustion
  order; this is the inverter carrier that scales with motor speed).
- **ICE base timbre:** body-style anchor, plus power and redline trim, plus a
  drivetrain trim (`FWD +6`, `AWD +2`, `RWD -3` Hz), clamped to `40..600`.
- **EV base timbre:** `420 + (redlineRpm − 14000) × 0.035 + powerHp × 0.04 + drivetrain trim`,
  clamped to `250..900`.
- **ICE whine:** `900 + redlineRpm × 0.11 + powerHp × 0.6 + body-style offset`,
  clamped to `500..4500`.
- **EV whine:** `4200 + powerHp × 3.2 + (redlineRpm − 14000) × 0.08`,
  clamped to `3800..9200`.
- **Exhaust noise:** EV fixed at `0.03`; ICE is `exhaustBase + powerHp × 0.00018`,
  clamped to `0..0.95`.
- **Label:** `"<character> · <rounded powerHp> hp"`, so every one of the 24 cars
  has a unique label and every body style has its own character family.

### `engineFrequency(rpm, redline, profile)`

```
safeRedline = finite(redline) && redline > 0 ? redline : 8000
safeRpm     = finite(rpm) ? clamp(rpm, 0, safeRedline) : 0
firingAtRedline = profile.firingFrequencyHz > 0
                     ? profile.firingFrequencyHz
                     : (safeRedline / 60) × (profile.cylinders / 2)
result = clamp(firingAtRedline × (safeRpm / safeRedline), 20, 8000)
```

At `rpm = redline` the result equals the profile's `firingFrequencyHz` (clamped);
at `rpm = 0` it clamps to the 20 Hz floor. `profile.cylinders` is the fallback source
of firing frequency if a caller supplies `firingFrequencyHz <= 0`.

### `sirenGain(distance)`

```
null / non-finite       → 0
distance >= 220 m       → 0
distance <= 20 m        → 1
otherwise                 → (220 − distance) / 200     (linear 0..1)
```

Exactly `0` at 220 m, exactly `1` at 20 m, and `0.5` at 120 m.

---

## 5. How every car gets its character

`GameAudio` imports the canonical `data/cars.json` directly (no duplicated car
table). `setEngineCharacter(carId)` maps the id to its row and calls
`engineProfileFor`. `update(dt, state)` also auto-syncs when `state.carId` differs
from the current profile, so callers can simply pass the current car in each frame.

On every update the engine layer uses:

- **Pitch:** `engineFrequency(pitchRpm, redline, profile)` drives the fundamental
  oscillator; the third oscillator tracks `2 × firing`; the second tracks
  `baseTimbreHz`; the whine oscillator tracks `whineHz`. EVs use an effective rpm
  floor of `12 %` of redline so they hum at standstill.
- **Waveforms:** EV = sine fundamental, triangle body, sine harmonic, triangle
  whine; ICE = sawtooth fundamental, triangle body, square harmonic, sine whine.
- **Load/gain:** `load = 0.11 + 0.16 × (rpm/redline) + 0.09 × throttle`, × `1.22`
  on nitro, clamped to `0.65`. Relative oscillator gains: EV
  `{0.42, 0.24, 0.16, 0.32}`, ICE `{0.55, 0.28, 0.17, 0.05}`.
- **Low-pass cutoff:** EV `700 + firing × 1.4 + throttle × 1800 + speedNorm × 900`
  (clamped `700..7200`); ICE `180 + firing × 4.2 + throttle × 1500 + speedNorm × 700`
  (clamped `180..6500`); × `1.25` on nitro.
- **Exhaust noise:** EV `load × 0.02`; ICE
  `load × (0.35 + 0.45 × throttle) × exhaustNoise`.
- **Whine:** EV gets a large share of the mix (`0.32`), ICE only `0.05` for a
  subtle turbo/gear whine.

Continuous parameter changes use `AudioParam.setTargetAtTime` (with caught fallbacks
for minimal environments), so there are no stepped gain or frequency changes.

### Full 24-car profile table

Values below are the deterministic output of `engineProfileFor` for the current
`data/cars.json` (24 cars, 24 unique labels).

| Car id | Car | Body style | Cyl. | Firing @ redline (Hz) | Base timbre (Hz) | Whine (Hz) | Exhaust noise | Label |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `ardoise-rive` | Ardoise Rive | `hatch` | 4 | 220 | 193.63 | 2015.2 | 0.413 | Buzzy inline-4 hatch · 182 hp |
| `fennec-r19` | Fennec R19 | `sports` | 4 | 240 | 174.22 | 1968.8 | 0.521 | High-revving flat-4 coupe · 228 hp |
| `okami-kaze` | Okami Kaze | `tuner` | 6 | 380 | 202.54 | 2321.6 | 0.61 | Razor-sharp inline-6 tuner · 276 hp |
| `solis-tempest` | Solis Tempest | `muscle` | 8 | 426.67 | 60.73 | 1589.2 | 0.782 | Thumping V8 muscle · 342 hp |
| `halden-k4` | Halden K4 | `sedan` | 6 | 340 | 114.08 | 1723 | 0.379 | Smooth inline-6 saloon · 325 hp |
| `ardoise-rive-cup` | Ardoise Rive Cup | `hatch` | 4 | 233.33 | 195.18 | 2097 | 0.424 | Buzzy inline-4 hatch · 245 hp |
| `fennec-r19-clubsport` | Fennec R19 Clubsport | `sports` | 4 | 253.33 | 176.08 | 2063.2 | 0.536 | High-revving flat-4 coupe · 312 hp |
| `okami-raijin` | Okami Raijin | `tuner` | 6 | 390 | 209.48 | 2409 | 0.629 | Razor-sharp inline-6 tuner · 385 hp |
| `lumin-arc` | Lumin Arc | `ev` | 0 | 2320 | 442.4 | 5832 | 0.03 | High-voltage electric whine · 510 hp |
| `halden-k4-touring` | Halden K4 Touring | `sedan` | 6 | 345 | 115.67 | 1791.6 | 0.396 | Smooth inline-6 saloon · 421 hp |
| `kestrel-sable-gt` | Kestrel Sable GT | `gt` | 8 | 466.67 | 87.34 | 1883.6 | 0.542 | Sonorous V8 grand tourer · 456 hp |
| `solis-tempest-gt` | Solis Tempest GT | `muscle` | 8 | 433.33 | 62.98 | 1684.2 | 0.807 | Thumping V8 muscle · 482 hp |
| `marinelli-tessa` | Marinelli Tessa | `supercar` | 8 | 546.67 | 133.98 | 2189.2 | 0.692 | Flat-plane V8 supercar · 512 hp |
| `kestrel-sable-rs` | Kestrel Sable RS | `sports` | 6 | 370 | 225.28 | 2181 | 0.578 | Screaming flat-6 coupe · 545 hp |
| `blackwell-regent` | Blackwell Regent | `gt` | 8 | 453.33 | 88.65 | 1925.8 | 0.561 | Sonorous V8 grand tourer · 563 hp |
| `lumin-arc-apex` | Lumin Arc Apex | `ev` | 0 | 2400 | 481.48 | 6238.4 | 0.03 | High-voltage electric whine · 612 hp |
| `veyra-corsa` | Veyra Corsa V12 | `supercar` | 12 | 880 | 153.52 | 2360.8 | 0.724 | Howling V12 supercar · 688 hp |
| `marinelli-tessa-stradale` | Marinelli Tessa Stradale | `supercar` | 8 | 573.33 | 136.82 | 2322.6 | 0.719 | Flat-plane V8 supercar · 661 hp |
| `fennec-r19-gtp` | Fennec R19 GTP | `sports` | 6 | 410 | 227.57 | 2312.8 | 0.591 | Screaming flat-6 coupe · 618 hp |
| `tarn-vind` | Tarn Vind | `ev` | 0 | 2480 | 521.64 | 6731.2 | 0.03 | High-voltage electric whine · 741 hp |
| `blackwell-regent-speed` | Blackwell Regent Speed | `gt` | 8 | 466.67 | 91.03 | 2031.2 | 0.586 | Sonorous V8 grand tourer · 702 hp |
| `aurelis-nerva` | Aurelis Nerva | `hypercar` | 8 | 600 | 166.27 | 2600.8 | 0.765 | Hybrid V8 hypercar · 918 hp |
| `tarn-storm` | Tarn Storm | `ev` | 0 | 2640 | 602.56 | 7764.8 | 0.03 | High-voltage electric whine · 1014 hp |
| `veyra-merlino` | Veyra Merlino | `hypercar` | 12 | 920 | 183.59 | 2663.6 | 0.777 | Hybrid V12 hypercar · 986 hp |

Examples of the resulting contrast:

- **Veyra Corsa V12** (`veyra-corsa`): 12 cylinders, 880 Hz firing at 8 800 rpm,
  0.724 exhaust noise, saw/square harmonic stack.
- **Lumin Arc** (`lumin-arc`): 0 cylinders, 2 320 Hz inverter carrier, 5 832 Hz
  electric whine, 0.03 exhaust noise, sine/triangle oscillators.
- **Solis Tempest** (`solis-tempest`): V8 muscle, 426.67 Hz at 6 400 rpm, low
  60.73 Hz body timbre, 0.782 exhaust noise.
- **Ardoise Rive** (`ardoise-rive`): buzzy 4-cylinder, 220 Hz at 6 600 rpm,
  193.63 Hz body timbre, 0.413 exhaust noise.
- **Unknown ids:** safe fallback to a 300 hp RWD sports prototype profile; audio
  never fails because a car is missing from the table.

---

## 6. What is synthesised

### Continuous layers (`update`)

| Layer | Trigger | Synthesis and control |
| --- | --- | --- |
| Engine tone | race state | 3 oscillators + 1 whine oscillator + filtered exhaust noise. Frequencies from `engineFrequency`, `baseTimbreHz` and `whineHz`; low-pass cutoff and gains from rpm, throttle, speed and nitro. Per-car character from the profile. |
| Exhaust noise | race state | Looping white noise → band-pass at `baseTimbreHz × (1.6 + 3.5 × rpmNorm)` for ICE (fixed 900 Hz for EV) → gain scaled by `exhaustNoise`, load and throttle. EV gain is `load × 0.02` (near silent). |
| Tyre squeal | `driftSlip` and speed | White noise → band-pass `1900 + 1300 × slip + 500 × speedNorm` Hz (Q 5.5) → gain `0.24 × slip × clamp((speedKmh − 8) / 70, 0, 1)`; × `0.82` when wet. |
| Wind | speed | White noise → band-pass `450 + windDrive × 2400` Hz → gain `windDrive × 0.13`, where `windDrive = (speedKmh / 300)^1.35`. |
| Road rumble | speed | White noise → low-pass `120 + speedNorm × 260` Hz → gain `speedNorm × 0.10`. |
| Rain ambience | `wet === true` | White noise → band-pass `3000 + speedNorm × 1600` Hz → gain `0.11`; otherwise 0. |
| Nitro lift | `nitroActive` | Engine load × `1.22`, engine filter cutoff × `1.25`, whine × `1.06`; continuous band-pass hiss at gain `0.075 + 0.035 × throttle`; rising edge also fires the whoosh. |
| Siren | `sirenActive` | Square + sawtooth oscillators alternate between 660 Hz and 880 Hz every 0.45 s (saw at half the tone), band-pass 1200 Hz. Gain = `0.09 × sirenGain(distance)`. `null` distance yields 0. Pan is a slow proximity-scaled sweep (see limitations). |
| Kerb rumble | `onKerb` and moving | White noise → low-pass 170 Hz → gain `(0.1 + 0.08 × speedNorm) × chatter`, where chatter is a 22 Hz wobble between 0.7 and 1.0. |
| Gear shift blip | gear change | Detected in `update` when `state.gear` changes; calls `playGearShift(+1/-1)`. Also callable directly. |
| Music | `musicMode !== "off"` | Look-ahead scheduled voices on the music bus, ducked in races. |
| Idle / `state === null` | not in a race | All car layers fade to 0; music runs at non-race level; UI/reward/confirm sounds remain available on the effects bus. |

### One-shot effects

| Method | Synthesis |
| --- | --- |
| `playNitro()` | Looping noise → band-pass sweeping 280 → 3600 → 900 Hz; gain attack to 0.28, `setTargetAtTime` decay; ~0.62 s source. |
| `playCollision(intensity)` | `i = clamp(intensity, 0, 1)`. Sine thump `128 + 32i → 38 Hz` at peak `0.16 + 0.32i`; triangle knock `340 → 170 Hz` at peak `0.03 + 0.08i`; low-pass noise crunch `950 → 160 Hz` at peak `0.05 + 0.2i`. |
| `playGearShift(direction)` | Triangle blip `195 → 116 Hz` on upshift or `118 → 188 Hz` on downshift, peak 0.075, plus a short 2800 Hz band-pass noise tick. |
| `playCountdownBeep(final?)` | Triangle lead plus sine body. Normal: 680 Hz / 0.11 s gate. Final: 1040 Hz / 0.34 s gate with 520 Hz body. |
| `playFinish(success)` | Success: triangle notes C5 523.25, E5 659.25, G5 783.99, C6 1046.5 Hz at 0, 0.105, 0.21, 0.33 s, with octave shimmer and a final octave sparkle. Failure: A4 440, F4 349.23, D4 293.66, A3 220 Hz at 0, 0.13, 0.26, 0.4 s with lower-octave body and darker 1700 Hz filter. |
| `playUiClick()` | 1050 Hz sine, 16 ms gate, peak 0.06. |
| `playUiConfirm()` | 740 Hz then 987.77 Hz triangle notes, 70 ms apart. |
| `playReward()` | E5 659.25, G#5 830.61, B5 987.77, E6 1318.51 Hz sine arpeggio with an octave sparkle per note and a longer last note. |

### Procedural music (`src/audio/score.ts`)

Each mode has its own tempo, key, four-bar progression and pattern. One bar is 16
sixteenth-note steps; the loop is 64 steps.

| Mode | BPM | Key | Progression (one bar each) | Character |
| --- | ---: | --- | --- | --- |
| `menu` | 88 | A minor | Am9 → Fmaj7 → Cmaj9 → Em7 | Sparse late-night synth pad, glassy sine arpeggio, triangle sub-bass, one soft kick, two soft hats |
| `garage` | 100 | D minor | Dm7 → B♭maj7 → Gm7 → A7sus4 | Mechanical garage pulse: square bass, saw pad, triangle plucks, tight syncopated kick, six hats |
| `race` | 132 | E minor | Em9 → Cmaj7 → Gadd9 → Dsus4 | Restrained four-on-the-floor pulse, driving saw bass eighths, short triangle stabs, offbeat hats |
| `results` | 82 | F major | Fmaj9 → Am7 → B♭maj7 → Cadd9 | Warm sine pads, slow bell-like arpeggio, soft kick/hat |

Scheduler:

- A 25 ms `setInterval` plus every `update(dt, …)` call invokes `scheduleMusic()`.
- It schedules every sixteenth-note step whose time falls within the next `0.12 s`
  of `AudioContext.currentTime` (up to 16 steps per pass). If the context is
  suspended or the timer is throttled, it resumes from the current time when the
  clock advances.
- Pad voices last a bar (slightly overlapping with the next via a `setTargetAtTime`
  release); bass and arpeggio voices have per-step gates; kick is a pitch-swept sine
  and hats are high-passed noise.
- Changing mode fades each previous score voice's gain over an 8 ms time constant
  and stops those sources at `now + 0.05 s`, resets the step to bar 0, and starts
  the new mode at `now + 0.06 s`. `"off"` stops the timer, stops score voices and
  mutes the music bus.
- All notes use low internal velocities and pass through the mixer's race ducking,
  so the score cannot mask the engine while driving.

---

## 7. Testing and verification

Test file: `tests/unit/audio.test.ts` (47 tests).

Coverage:

- `engineProfileFor`: all 24 cars valid, 24 unique labels/profiles, 9 distinct body
  styles with non-overlapping label families, EV vs ICE (cylinders, whine, exhaust),
  V12 identification (Corsa and Merlino) vs V8 siblings, muscle vs hatch, sports
  cylinder logic, drivetrain/power/redline influence, determinism and sanitisation.
- `engineFrequency`: linear rpm scaling, redline, 20 Hz floor, upper clamping,
  cylinder fallback, monotonic sweep, EV vs V12, invalid input handling.
- `sirenGain`: `null`, 220 m, 20 m, linear midpoint, monotonic sweep and non-finite
  values.
- `mixerGains`: non-race silencing, race ducking and ordering, dynamic music cap,
  master scaling, clamping, no input mutation and default-mix margins.
- `MUSIC_SCORES`: four distinct tempos/keys/progressions, 16-step patterns and
  four-bar chord progressions.
- `GameAudio` without Web Audio: no context at construction, `unlock()` resolves
  false, all methods safe no-ops, mix merge/clamp/copy.
- `GameAudio` with a fake Web Audio graph: single lazy context, concurrent/repeated
  unlock, `webkitAudioContext` fallback, master/per-bus gains, mute, V12 vs EV
  oscillator pitch, EV exhaust silence, tyre/wet/kerb/siren layer mapping, race
  music ducking, score scheduling/stopping, all one-shots, countdown normal vs
  final (frequency, duration, auto-final), `stopAll` fade/restore, `dispose` close
  and post-dispose safety.

Commands run from the repository root:

```powershell
bun run --bun test tests/unit/audio.test.ts
# Test Files  1 passed (1)
# Tests       47 passed (47)

bunx tsc --noEmit --strict --noUnusedLocals --noUnusedParameters --target ES2022 `
  --module ESNext --moduleResolution bundler --resolveJsonModule `
  --lib ES2022,DOM,DOM.Iterable --skipLibCheck --allowImportingTsExtensions `
  src/audio/audio.ts src/audio/score.ts
# no diagnostics (exit 0)
```

`bun run --bun typecheck` was also run: at the time of writing it reports only the
unrelated `src/vehicle/physics.ts(395,13): error TS6133: 'isLeft' is declared but
its value is never read.` (owned by another agent). `bunx tsc -p tsconfig.test.json
--noEmit` reports no diagnostics in the audio test; its only error is the unrelated
`vitest.config.ts(10,5)` `poolOptions` deprecation/type error.

---

## 8. Limitations

- **Siren panning:** `EngineUpdate` provides distance but no bearing. To avoid
  pretending to know a direction, pan is a slow sinusoidal sweep whose width scales
  with proximity (`sirenGain(distance)`): nearly centre at 220 m, ±0.83 at close
  range. It is not a directional HRTF pan.
- **Synthetic timbres, not recordings:** engines, exhaust, tyres, rain, kerb and
  siren are oscillator/noise approximations. They are recognisably different by car
  character, but they do not reproduce an exact engine's spectral fingerprint.
- **Cylinder counts are inferred heuristically** from `bodyStyle`, `powerHp` and the
  V12 name pattern, because `data/cars.json` does not have an explicit cylinder
  field. V12 names are the two Veyra cars; other supercars/hypercars are V8s, sports
  cars switch from flat-4 to flat-6 at 500 hp, and all EVs are zero-cylinder.
- **Browser autoplay policies:** playback cannot begin until `unlock()` is called
  from a user gesture; if the browser refuses `resume()`, `unlock()` resolves `false`
  and the game should retry on the next gesture.
- **Web Audio availability:** only `AudioContext`/`webkitAudioContext` are supported.
  In environments without Web Audio (Node unit tests, some embedded browsers) the
  class is intentionally silent and safe.
- **Scheduler timing:** the 25 ms timer plus 0.12 s look-ahead is lightweight and
  resilient to throttling, but background tabs may delay timer callbacks; music
  resynchronises to the current time when the tab becomes active.
- **Finite score loops:** each mode is a four-bar, 64-step loop built from a handful
  of voices; there is no adaptive arrangement, lyrics, or audio file streaming.
- **No persistence:** mix and mute are in-memory only. The game must save/reload
  settings via its own settings service.
- **Linear mixer law:** gains are simple linear multipliers clamped to `0..1`; no
  loudness normalisation or limiter is applied. The default levels and low score
  velocities leave headroom, but extreme user faders can sum above full scale in the
  browser's output stage.
- **Fixed sample-rate-dependent noise:** the noise buffer is generated from
  `Math.random()` at the context sample rate, so exact noise samples differ between
  runs; deterministic pure helpers are unaffected.
