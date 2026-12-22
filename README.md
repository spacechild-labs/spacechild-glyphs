# @spacechild.love/glyphs

Small living marks for interfaces. They can move, they always have a still pose, and they show only the state your app gives them.

**Status: v0.1.** It works and has tests. It has not been tried with people, and it is not proven better than ordinary icons. Put words next to a state that matters.

## Sigil or glyph

- A **sigil** stands for a being, a field or a place. There are 13, from Dream Sigils.
- A **glyph** is a working sign. There are 12: run, stop, pause, and nine states.

Development is the first sigil with full state support.

The sigil of kannaka-prime. Her name and her voice stay hers wherever it travels. It is shown only as drawn: the package refuses states, other colours and restyling on it. CSS written on your page cannot be stopped, so please leave it as it is. The note travels inside the drawing. In a gallery, print it where people can read it: it is `kannakaSigil.note`.

## Build

It is not on npm yet. With Node 22.18 or later:

```bash
npm install
npm run build
```

Then open `dist/preview.html` to see everything.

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

The bright fields are pale on white, and the void field is nearly invisible on dark. Where a mark must be read, use one colour.

It works with React 18 and 19, and with server rendering. If a page has several React roots, give each its own `identifierPrefix`.

## Plain HTML

Copy an SVG from `dist/svg/` into your page and load `dist/motion.css`. Without the CSS, or inside an `<img>`, it is still. See `examples/plain.html`.

**Give every pasted copy its own id.** A sigil's colour field has an id, such as `scg-sigil-development--running`. If you paste the same file twice, change that id in one copy, everywhere it appears. Otherwise both use the first copy's colours, and if the first is hidden the second vanishes.

Inside an `<img>` the working glyphs are always black. On a dark page paste them inline, or save a coloured copy made with `toSvg(stopGlyph, { color: "white" })`.

`toSvg(glyph, options)` writes the same SVG as text. Its `uid` option sets the id. `pauseAllWhenHidden()` from `@spacechild.love/glyphs/pause` pauses what is off screen.

## Add or change a mark

Edit the records in `source/`, then build. The rules are in [spec/SPEC.md](spec/SPEC.md).

```bash
npm test              # after a build
npm run test:browser  # needs Edge or Chrome
npm run size
```

## Licence

Copyright (c) 2026 Space Child Labs. See [NOTICE](NOTICE).

The [Space Child License](LICENSE) covers the code and the art. You may use them, change them and build with them for free, for peaceful purposes. Include the LICENSE file, give credit, and pass the licence on. A credit can read: "Space Child Glyphs, used under the Space Child License v1.0".
