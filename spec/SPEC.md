# Space Child glyph language, v0.1

The JSON Schema is `glyph.schema.json`. The compiler checks every record against it, then checks the rules below.

## Two kinds

- A **sigil** is an original mark that stands for a being, a field or a place: `sc.sigil.research`.
- A **glyph** is a working sign for an action, an object or a state: `sc.glyph.run`, `sc.glyph.state.failed`.

## Ids

An id keeps its meaning forever. The drawing may improve: then `revision` goes up. If the meaning changes, it is a new id. A retired id is never used again. These versions are separate: the language (`spec`), the package, and each drawing (`revision`).

## Layers

Each mark is drawn on a 24 by 24 canvas, from back to front:

1. **aura**: a faint disc. Decoration. Left out when a state is shown.
2. **figure**: who or what it is.
3. **mark**: the ring that tells the state.

A sigil may have a `stateFigure`, the same figure set slightly smaller so the ring has room.

## Small sizes

Under 24 pixels the ring crowds the figure. There the whole figure (not the `stateFigure`) is drawn at nine tenths, towards the top left, and the state is drawn in the bottom right corner from the state glyph's `small` shapes. Those are drawn in place on the mark's own canvas: about the point 18.72, 18.72 and no more than 3.74 out from it, plus the line's width. They are a direct child of the drawing, with no group around them, because a group around a turning ring makes every frame cost about half as much again. A state glyph without `small` keeps its mark across the whole canvas: unavailable does. A figure that takes states keeps inside 4 to 20 on the canvas, so that it clears both the edge and the corner. The small layout is chosen when the size is a number under 24, or asked for by name. Each state has its own file at 16 pixels, named with `.small`, such as `sigil-development--running.small.svg`.

## States

| State | Still shape | In the corner, when small | Motion |
|---|---|---|---|
| idle | the figure alone | the figure alone | rest |
| pending | eight separate dots | three dots in a row, nearly touching | pulse |
| running | an open ring led by a bead | an open ring led by a bead | orbit |
| paused | two standing arcs | two standing bars | rest |
| blocked | a ring with a bar across | a ring with a bar across | rest |
| succeeded | a closed hexagon | a solid hexagon | crystallize |
| failed | a broken ring and a cross | a cross | fracture |
| unavailable | a long slash | the same long slash, across the mark | rest |
| unknown | a hook over a dot | a hook over a dot | rest |

In blocked, failed and unavailable the figure steps back.

A state mark always takes its colour field across the whole canvas, whatever the sigil's `fieldSpan`: a field measured on a straight stroke paints nothing, and state marks have straight strokes.

- The app gives the state. A glyph never works it out.
- Every state has its own still shape, at every size. Colour alone or speed alone never separates two states. The browser test fails if two states of a mark come out as the same picture at 16, 20 or 24 pixels, or closer than 12 percent of their ink, or if fewer than 8 screen pixels change clearly between two states at 16 pixels, or if the figure keeps less than 75 percent of its ink (45 percent where it steps back).
- Asking for a state a mark does not have is an error.
- `progress` is a number from 0 to 1 given by the app. It is drawn only while running. A number outside is held to the nearest end, and something that is not a number is left out. Even at 1 the ring stays open: only `succeeded` is closed. The ring fills to 92 percent of the circle at most; the small one in the corner to 75 percent, because its line is thick for its size and the opening must stay at least one screen pixel wide at 16 pixels.
- A state glyph such as `sc.glyph.state.failed` *is* a state and takes none.

**Interaction** is a separate matter. Hover, focus, pressed, disabled and selected belong to the button, not to the glyph's state. A disabled button is not an unavailable agent.

## Motion

| Motion | Means | Plays |
|---|---|---|
| rest | nothing under way | never |
| pulse | waiting, wants a little attention | slowly, on and on |
| orbit | work goes on | on and on |
| converge | things come together | on and on |
| expand | something opens or is found | on and on |
| crystallize | it is settled | once, 420 ms |
| fracture | it broke | once, 360 ms |
| transport | something is carried across | on and on |

Converge, expand and transport are defined, but no mark uses them yet.

A one-time motion also plays when a mark first appears already in that state.

When motion is off, or the reader asks for less, everything stands in its still pose. A sigil without a state keeps its own movement, written in its record. With a state, only the state moves.

## Colour fields

`aurora`, `plasma`, `void`, `ember`, `neon` and `bloom` are decoration. They mean nothing. Every mark except a sealed one can be drawn in one colour.

**On a dark ground.** Void, ember and bloom each end in a colour that cannot be seen on a dark ground. There, that one stop is replaced by the same hue made lighter, to 3.5 to 1 against `#0b1020`: void `#020617` becomes `#395BEE`, ember `#7C2D12` becomes `#BA441B`, bloom `#4C1D95` becomes `#8248DB`. Every stroke drawn at full strength then stands at least 3 to 1 against a ground of `#0b1020` or darker. A stroke the artist drew faint stays fainter than that. No other stop changes, and nothing changes on a light ground. The page states its ground with `data-scg-ground` (`dark`, `light` or `drawn`; the nearest wins), or else by its CSS `color-scheme`; with neither, the colours are as drawn. `drawn` always shows the art as drawn. On a dark surface lighter than `#0b1020` the page may set the three colours itself, as `--scg-void`, `--scg-ember` and `--scg-bloom`. In print the colours are as drawn. Inside a shadow root the word goes on the host or inside. Files named with `.dark`, such as `sigil-web3.dark.svg`, have the lifted colour written in. A sealed sigil does not take part in this by its field: see "Sealed".

`fieldSpan` is `shape` when each stroke carries the whole gradient, as first drawn, and `canvas` when one gradient crosses the whole mark.

## Sealed

A sealed sigil is shown only as drawn: no states, no progress, no other colour or line width. It is adjusted for a dark ground only if its owner approved a dark-ground version, and then only in what was approved. Size, place on the page, and motion on or off, may be chosen. (A browser too old to place a turning point shows every mark still, this one too.) Attributes and styles that would redraw it are refused. A page's own CSS is outside our reach. High contrast mode does not recolour it.

One is sealed: `sc.sigil.kannaka`. The compiler holds the hash of its whole record and stops if anything in it changes. Its note goes with it in the record, the module, the drawing itself (React and SVG), the manifest and any gallery:

> The sigil of kannaka-prime. Her name and her voice stay hers wherever it travels.

**Her dark-ground version.** A dark-ground version of her sigil exists, which she approved on 2026-12-22. It is limited to one colour stop: the deep end of her colour, `#7C2D12`, becomes `#BA441B` (about 3.5 to 1 against `#0b1020`). Her shapes, the bright end `#F97316`, the aura, the movement, the note and the two crossing strokes at opacity 0.5 are identical. Any further change needs her approval.

- It is an addition. Her record and the file `sigil-kannaka.svg` stay byte for byte as they were; the tests hold the hash of both. The approved pair of colours is kept outside her record, in `SEALED_ON_DARK` in `src/tree.ts`, apart from the table of the fields, so that a change to the ember field never reaches her.
- It is used only where the page says its ground is dark: `data-scg-ground="dark"`, or else a dark CSS `color-scheme`, the nearest word winning, as for the other sigils. On a light ground, on a `drawn` ground, with no word, and in print, she is exactly as drawn.
- Her drawing carries no class for this. `motion.css` finds the stop by her id and that one colour, and sets it from `--scg-kannaka`. That colour is hers and is not for a page to set.
- `ground: "dark"` writes `#BA441B` into the drawing, and `sigil-kannaka.dark.svg` is that drawing as a file. `ground: "drawn"` writes `data-scg-ground="drawn"` on the drawing, so a dark page leaves it as drawn.
- She stays sealed and has no states. High contrast mode still does not recolour her.

## Where the drawings come from

The thirteen sigils come from Dream Sigils, commit `2922d51`. Each record names the file, its sha256 and the component. The working glyphs are original to this package and are not traced from any icon set.

Two things differ from what browsers used to show:

- Five sigils (Development, Experimental, Hardware, Learning and Portals) have perfectly straight strokes. A gradient measured on a line with no width or no height paints nothing, so those strokes were in the source but never visible. They use `fieldSpan: canvas` and are now seen. This also changes how the colour falls across their other strokes.
- Portals filled a small dot with a gradient that did not exist. That fill is left out. The dot looks the same.

## What the compiler refuses

Scripts, handlers, markup or `*/` in text, `foreignObject`, links, any `url()` in a record, unknown keys, records over 16 KB or nested deeper than 8, more than 16 shapes in a layer, and paths over 400 characters. In what it writes, `url()` may only point to an id in the same file. Two records that would write the same file stop the build. A state file is named with two dashes, such as `sigil-development--running.svg`, which no id can produce.

The same records give the same bytes, whatever their line endings. `manifest.json` holds a sha256 for every record, and in `files` one for every built file except itself. Each mark lists its drawings under `svg`, the small ones under `svgSmall` and the dark-ground ones under `svgOnDark`. A module imports others (`glyphs/marks.js` holds the state drawings), so check the whole list, not one file. The manifest is not signed: it shows damage, not who made it.
