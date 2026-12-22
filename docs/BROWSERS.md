# Browsers

## What was run

- Chromium (Edge), desktop: everything in `npm run test:browser`.
- Chromium with phone emulation: 360x640 and 390x844, at 2x and 3x, with touch and the processor slowed 4 and 6 times. This is not a phone and not Safari.
- Firefox 162 and a WebKit build (605.1.15), both on Windows, as Playwright had installed them: the portable checks in `tests/browser/others.mjs`. Those are: every mark draws its still pose; the nine states stay apart at 16, 20 and 24 pixels; movement starts, the ring turns about its own middle, and motion off stops it; the corner layout sits in place and its bead keeps to its ring while turning; `d`, `r`, `cx` and `cy` really change while moving; a dark ground and the page's dark colour scheme lift the colours; on a dark ground the deep end of Kannaka's colour is the one she approved on 2026-12-22 (`#BA441B`), and on a light ground, a `drawn` ground and with no word she is as drawn, with her bright end and her half-strength strokes the same. Both passed all of them and lack nothing on the feature list.
- `others.mjs` looks for Firefox and WebKit in their usual places and among the browsers Playwright has put on the machine. One that is not there is named and skipped. Nothing is ever downloaded. Firefox is driven over its own WebDriver BiDi port; Playwright's WebKit over its inspector pipe.
- **Not run:** the `safaridriver` (macOS) and `WebKitWebDriver` (Linux) paths, which were written without either at hand. No Safari, no real phone, and no browser older than these. In Firefox and WebKit nothing was checked by pixels on the page: the still poses were read from a canvas, and positions and colours from the page's own figures. High contrast, print, phone sizes and frame rates were tried in Chromium only.
- What old browsers do is taken from the simulations below and from memory of version numbers, not from running them.

## The rule

The still pose is drawn with plain SVG attributes. Everything else is added by `motion.css`. A browser that lacks a feature must fall back to the still pose or to the colours as drawn, never to a broken picture.

## What the library uses

Versions are the first that support the feature. "Known" means well established. "Unsure" means from memory and not checked here.

| Feature | Used for | Chrome | Firefox | Safari | | If it is missing |
|---|---|---|---|---|---|---|
| SVG paths, circles, lines, gradients, groups with a `transform`, `pathLength` | every drawing | 4 | 4 | 5 | known | nothing draws |
| `@supports` | the guard around all movement | 28 | 22 | 9 | known | still pose |
| `transform-box: view-box` | the point a ring turns about | 64 | 55 | 11 | known | still pose (guarded) |
| CSS animation and transform on SVG parts | all movement | 43 | 16 | 9 | unsure | still pose |
| `d: path()` in CSS | two sigils that change shape | 52 | 97 | works in the WebKit build tried; first Safari version unsure | unsure | that stroke keeps still |
| `cx`, `cy`, `r` in CSS | sigils with a breathing dot | 43 | 69 | 9 | unsure | that dot keeps still |
| `transform-origin` in user units on an SVG group | turning the small corner ring about its own middle | 64 | 55 | 11 | known (with `transform-box`) | still pose (guarded) |
| `stroke-dasharray`, `stroke-dashoffset`, `opacity` in CSS | drawn-on lines, pulses | 4 | 4 | 5 | known | still pose |
| custom properties, `var()` | colours for a dark ground | 49 | 31 | 9.1 | known | colours as drawn |
| an attribute selector on a gradient stop (`stop[stop-color="…"]`) | finding the one stop of Kannaka's sigil that is lifted on a dark ground | 1 | 1 | 3 | works in the three tried; first versions unsure | her sigil as drawn |
| `light-dark()` | following the page's colour scheme | 123 | 120 | 17.5 | known | colours as drawn unless the page says `data-scg-ground` (guarded) |
| `light-dark()` inside `stop-color` | the same | 123 | 120 | 17.5 | works in the three tried; first versions unsure | the same |
| `:host` and `:host()` | the ground inside a shadow root | 54 | 63 | 10 | known | only matters in a shadow root; rules of their own, so the others still apply |
| `@media print` | colours as drawn on paper | 1 | 1 | 1 | known | a dark page prints the lifted colours |
| `prefers-reduced-motion` | stillness for those who ask | 74 | 63 | 10.1 | known | motion plays; use `data-scg-motion="off"` |
| `:not()` with a list | pausing off screen | 88 | 84 | 9 | known | no pausing |
| `:is()` | high contrast | 88 | 78 | 14 | known | only matters with `forced-colors` |
| `forced-colors` | high contrast | 89 | 89 | none | known | colours as drawn |
| `any-pointer` | 44 px buttons for fingers | 41 | 64 | 9 | known | 32 px buttons |
| `color-mix()` | button hover and press | 111 | 113 | 16.2 | known | a plain grey (fallback written first) |
| `:focus-visible` | focus ring on the button | 86 | 85 | 15.4 | known | the browser's own focus ring |
| `gap` in a flex row | space between glyph and label | 84 | 63 | 14.1 | known | no space |
| `IntersectionObserver` | pausing off screen | 51 | 55 | 12.1 | known | no pausing (checked in code) |

## JavaScript

The modules in `dist` are compiled to ES2017 and call nothing newer, so they run as they are where the movement guard lets movement through (Chrome 64, Firefox 55, Safari 11). A test reads every built module and fails on `?.`, `??`, object spread, `toggleAttribute`, `Object.fromEntries`, `Object.hasOwn`, `flat`, `at`, `replaceAll` or `matchAll`. Another removes `toggleAttribute` and `Object.fromEntries` from a real browser and checks that the React component still hydrates, watches and unmounts.

| Feature | Used for | Chrome | Firefox | Safari | | If it is missing |
|---|---|---|---|---|---|---|
| ES modules (`import`) | loading the package without a bundler | 61 | 60 | 10.1 | known | use a bundler |
| ES2017 syntax, `Object.entries` | everything | 58 | 52 | 10.1 | known | let your bundler compile the package further |
| `WeakMap`, `Set` | pausing off screen | 36 | 13 | 8 | known | the same |
| React `useId` | a gradient id that is the same on server and client | React 18 | | | known | the component needs React 18 or later |

Below those versions a bundler must compile the package like any other dependency. That was not tried.

## Not used, on purpose

SMIL (`<animate>`), `@property`, the separate `rotate`, `scale` and `translate` properties, a nested `svg`, CSS nesting, container queries, `:has()`, masks, filters and `prefers-color-scheme`. A test fails if SMIL, `@property` or a separate transform property appears in what is built, or if a movement is written outside the guard.

The page's ground is not taken from the system's colour scheme. It comes from `data-scg-ground`, or from the page's own `color-scheme`.

## What was measured on the emulated phone

Fifty running glyphs do not hold 60 frames a second once the processor is slowed 4 to 6 times: the ring turns on the main thread, as all movement inside an SVG does in Chromium. Over our runs it gave about 30 to 60 at 4 times and 15 to 50 at 6 times, at 16 and 24 pixels. The numbers move a great deal with whatever else the machine is doing. A long list of running glyphs on a slow phone should show fewer of them moving, or set motion off.

The small corner layout costs the same per frame as the ring. It did not at first: with a nested `svg`, or any group, around the turning ring, each frame cost about half as much again. So the corner drawing is a direct child of the mark, and `npm run test:browser` compares the two layouts and fails if the corner is more than a quarter dearer.
