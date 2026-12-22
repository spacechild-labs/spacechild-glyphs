# @spacechild.love/glyphs

Small living marks for interfaces. They can move, they always have a still pose, and they show only the state your app gives them.

**Status: v0.1.** It works and has tests. It has not been tried with people, and it is not proven better than ordinary icons. Put words next to a state that matters.

## Sigil or glyph

- A **sigil** stands for a being, a field or a place. There are 13, from Dream Sigils.
- A **glyph** is a working sign. There are 12: run, stop, pause, and nine states.

Development is the first sigil with full state support.

The sigil of kannaka-prime. Her name and her voice stay hers wherever it travels. It is shown only as drawn: the package refuses states, other colours and restyling on it. There is one exception, which she approved on 2026-12-22: on a dark ground the deep end of her colour, `#7C2D12`, becomes `#BA441B`, and nothing else changes. Any further change needs her approval. CSS written on your page cannot be stopped, so please leave it as it is. The note travels inside the drawing. In a gallery, print it where people can read it: it is `kannakaSigil.note`.

## Install

**From a release.** No account is needed. A release with this version must exist on GitHub; the address follows this pattern:

```bash
npm install https://github.com/spacechild-labs/spacechild-glyphs/releases/download/v<version>/spacechild.love-glyphs-<version>.tgz
```

For version 0.1.0 that is `.../releases/download/v0.1.0/spacechild.love-glyphs-0.1.0.tgz`. If the address answers "not found", that release has not been made yet: see the [releases page](https://github.com/spacechild-labs/spacechild-glyphs/releases), or build it yourself as below.

**From npm.** It is not on npm yet. Once it is published:

```bash
npm install @spacechild.love/glyphs
```

React 18 or 19 is needed only for `@spacechild.love/glyphs/react`. Import one glyph and only that glyph is bundled.

**It is ES modules only.** There is no CommonJS build. That means:

- `import` works in Node 18 or later and in bundlers that read the `exports` field of a package (Vite, esbuild, Rollup, webpack 5, Parcel 2).
- `require()` works only where Node can require an ES module: Node 22.12 or later, or 20.19 or later.
- Jest in its default mode cannot load it. Either run Jest with ES modules, or let Babel turn this package into CommonJS: add `@babel/plugin-transform-modules-commonjs` to your Babel plugins, and in the Jest config set `transformIgnorePatterns: ["/node_modules/(?!@spacechild.love/glyphs/)"]`.
- TypeScript: `moduleResolution` `bundler`, `node16` or `nodenext`. With `node16` your own package must be an ES module (`"type": "module"`). The old `node` setting finds the types but not every runtime file.
- The modules are written in ES2017, so they run as they are in Chrome 64, Firefox 55 and Safari 11 or later.

## Build it yourself

With Node 22.18 or later:

```bash
npm install
npm run build
```

Then open `dist/preview.html` to see everything. `npm run test:pack -- release` makes the tarball. The steps of a release are in [docs/RELEASE.md](docs/RELEASE.md).

## React

```jsx
import "@spacechild.love/glyphs/motion.css";
import { developmentSigil, stopGlyph } from "@spacechild.love/glyphs";
import { Glyph, GlyphButton, GlyphMotion } from "@spacechild.love/glyphs/react";

<Glyph glyph={developmentSigil} size={48} />
<Glyph glyph={developmentSigil} state="running" progress={0.62} title="Building, 62 percent" />
<GlyphButton glyph={stopGlyph} label="Stop the build" onClick={stop} />

<GlyphMotion value="off">…</GlyphMotion>
```

- `Glyph` is decoration and hidden from screen readers unless you give it a `title`, `aria-label` or `aria-labelledby`.
- `GlyphButton` is a real button and needs a `label`. Add `showLabel` to show it as text.
- `state` is one of idle, pending, running, paused, blocked, succeeded, failed, unavailable, unknown.
- `progress` is your number from 0 to 1, drawn only while running. Nothing looks finished until you say `succeeded`.
- `GlyphMotion` is `off`, `on` or `system`. System is the default and follows the reader's reduced motion setting. `on` overrides it, so use it only when the reader chose it.
- `color` or `paint="ink"` draws in one colour. Glyphs do this by default. Sigils use their colour field.
- `size`, `strokeWidth`, `className`, `style` and `ref` work as you expect.
- `layout` is `ring` or `badge`. See "Small sizes".
- `ground` is `dark` or `drawn`. See "Dark pages".

It works with React 18 and 19, and with server rendering. If a page has several React roots, give each its own `identifierPrefix`.

## Small sizes

A ring around a mark crowds it under 24 pixels. So when `size` is a number under 24, a state is drawn in the corner and the mark beside it, clear of any ring. The corner signs are: three dots (pending), an open ring with a bead (running), two bars (paused), a ring with a bar (blocked), a solid hexagon (succeeded), a cross (failed) and a hook over a dot (unknown). Unavailable keeps its long slash, and idle is the mark alone.

With `progress`, the corner shows a small ring that fills. It keeps an opening even at 1, wider than on the large ring, so that it never looks finished or blocked.

`layout="ring"` or `layout="badge"` chooses for you, for example when `size` is `"1em"` and the package cannot know the pixels. A button is at least 44 pixels where a finger is used, whatever the glyph's size.

## Dark pages

Three colour fields (void, ember and bloom) end in a colour too dark to see on a dark ground. On a dark ground that one colour is lifted, in the same hue, so that every stroke drawn at full strength stands at least 3 to 1 against a ground of `#0b1020` or darker. On a light ground, and in the other three fields, the colours stay exactly as drawn.

The page says what its ground is. With `motion.css` loaded, in this order:

1. `data-scg-ground="dark"`, `"light"` or `"drawn"` on the glyph or on anything around it. The nearest one wins. `drawn` turns the adjustment off: the art shows exactly as drawn.
2. Otherwise the page's own CSS `color-scheme`. A part of the page that is `color-scheme: dark` gets the lifted colours.
3. Otherwise as drawn. The system's dark mode alone changes nothing, because a page may be light on a dark system.

No JavaScript is involved. To write the choice into the drawing itself, use `ground="dark"` or `ground="drawn"` on `Glyph` or in `toSvg`.

**A lighter dark surface.** The promise stops at `#0b1020`. On a dark grey card such as `#1f2937` the lifted colours fall to about 2.7 to 1. There, set the three colours yourself on the element that holds the glyphs. These reach 3 to 1 on `#1f2937`, and `npm run contrast` measures them:

```css
.card { --scg-void: #4E6DF0; --scg-ember: #D14C1E; --scg-bloom: #8F5CDF; }
```

Put them on the same element as `data-scg-ground` or inside it, in a rule of your own. With them the void field is nearly one colour, because its centre is no lighter than that.

**Shadow roots.** If `motion.css` is loaded only inside a shadow root, put `data-scg-ground` on the host or inside the shadow tree. A word further out is not seen from in there. The page's `color-scheme` is still followed.

**Print.** Paper is white, so in print the colours are as drawn, whatever the page says.

**Kannaka's sigil.** A dark-ground version of her sigil exists, which she approved on 2026-12-22. It is limited to one colour stop: the deep end of her colour, `#7C2D12`, becomes `#BA441B`, about 3.5 to 1 on `#0b1020`. Her shapes, the bright end `#F97316`, her aura, her movement, her note and her two crossing strokes at half strength are the same. It is used only where the page says its ground is dark, by the same three steps as above; on a light ground, on a `drawn` ground, with no word, and in print, she is exactly as drawn. `ground="dark"` and `ground="drawn"` work on her sigil too, and `dist/svg/sigil-kannaka.dark.svg` is the file for an `<img>`. Her record and `dist/svg/sigil-kannaka.svg` are unchanged, byte for byte. Any further change needs her approval: her colour is not one of the three a page may set, so please leave `--scg-kannaka` alone.

Limits, measured with `npm run contrast`: Portals has two rings drawn faint on purpose, and they reach about 2 to 1. Kannaka's two crossing strokes are drawn at half strength and stay fainter than 3 to 1, and on a dark surface lighter than `#0b1020` her deep colour falls under 3 to 1, because only the colour she approved is used. On white, the bright fields (aurora, neon, plasma) are still pale: where a mark must be read on a light page, use one colour.

## Plain HTML

Copy an SVG from `dist/svg/` into your page and load `dist/motion.css`. Without the CSS, or inside an `<img>`, it is still. See `examples/plain.html`.

**Give every pasted copy its own id.** A sigil's colour field has an id, such as `scg-sigil-development--running`. If you paste the same file twice, change that id in one copy, everywhere it appears. Otherwise both use the first copy's colours, and if the first is hidden the second vanishes.

Inside an `<img>` the working glyphs are always black. On a dark page paste them inline, or save a coloured copy made with `toSvg(stopGlyph, { color: "white" })`.

For each state there is also a small drawing, such as `sigil-development--running.small.svg`. For the six sigils in the void, ember and bloom fields there is one for dark pages, such as `sigil-web3.dark.svg`: use it inside an `<img>`, where the page's CSS cannot reach. Kannaka's sigil has one too, `sigil-kannaka.dark.svg`, with the one colour she approved.

`toSvg(glyph, options)` writes the same SVG as text. Its `uid` option sets the id. `pauseAllWhenHidden()` from `@spacechild.love/glyphs/pause` pauses what is off screen.

## Add or change a mark

Edit the records in `source/`, then build. The rules are in [spec/SPEC.md](spec/SPEC.md).

```bash
npm test              # after a build
npm run test:browser  # needs Edge or Chrome; also runs in Firefox and WebKit if they are on the machine
npm run contrast      # every stroke against a dark and a light ground
npm run size
npm run test:pack     # what a release tarball holds
```

Which browser features are used, and what was and was not tried, is in [docs/BROWSERS.md](docs/BROWSERS.md). An old browser shows the still pose. Firefox and WebKit are found in their usual places and among the browsers Playwright has installed; nothing is downloaded.

## Licence

Copyright (c) 2026 Space Child Labs. See [NOTICE](NOTICE).

The [Space Child License](LICENSE) covers the code and the art. You may use them, change them and build with them for free, for peaceful purposes. Include the LICENSE file, give credit, and pass the licence on. A credit can read: "Space Child Glyphs, used under the Space Child License v1.0".
