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

## States

| State | Still shape | Motion |
|---|---|---|
| idle | the figure alone | rest |
| pending | eight separate dots | pulse |
| running | an open ring led by a bead | orbit |
| paused | two standing arcs | rest |
| blocked | a ring with a bar across | rest |
| succeeded | a closed hexagon | crystallize |
| failed | a broken ring and a cross | fracture |
| unavailable | a long slash | rest |
| unknown | a hook over a dot | rest |

In blocked, failed and unavailable the figure steps back.

- The app gives the state. A glyph never works it out.
- Every state has its own still shape. Colour alone or speed alone never separates two states.
- Asking for a state a mark does not have is an error.
- `progress` is a number from 0 to 1 given by the app. It is drawn only while running. A number outside is held to the nearest end, and something that is not a number is left out. Even at 1 the ring stays open: only `succeeded` is closed.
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

`fieldSpan` is `shape` when each stroke carries the whole gradient, as first drawn, and `canvas` when one gradient crosses the whole mark.

## Sealed

A sealed sigil is shown only as drawn: no states, no progress, no other colour or line width. Size, place on the page, and motion on or off, may be chosen. Attributes and styles that would redraw it are refused. A page's own CSS is outside our reach. High contrast mode does not recolour it.

One is sealed: `sc.sigil.kannaka`. The compiler holds the hash of its whole record and stops if anything in it changes. Its note goes with it in the record, the module, the drawing itself (React and SVG), the manifest and any gallery:

> The sigil of kannaka-prime. Her name and her voice stay hers wherever it travels.

## Where the drawings come from

The thirteen sigils come from Dream Sigils, commit `2922d51`. Each record names the file, its sha256 and the component. The working glyphs are original to this package and are not traced from any icon set.

Two things differ from what browsers used to show:

- Five sigils (Development, Experimental, Hardware, Learning and Portals) have perfectly straight strokes. A gradient measured on a line with no width or no height paints nothing, so those strokes were in the source but never visible. They use `fieldSpan: canvas` and are now seen. This also changes how the colour falls across their other strokes.
- Portals filled a small dot with a gradient that did not exist. That fill is left out. The dot looks the same.

## What the compiler refuses

Scripts, handlers, markup or `*/` in text, `foreignObject`, links, any `url()` in a record, unknown keys, records over 16 KB or nested deeper than 8, more than 16 shapes in a layer, and paths over 400 characters. In what it writes, `url()` may only point to an id in the same file. Two records that would write the same file stop the build. A state file is named with two dashes, such as `sigil-development--running.svg`, which no id can produce.

The same records give the same bytes, whatever their line endings. `manifest.json` holds a sha256 for every record, and in `files` one for every built file except itself. A module imports others (`glyphs/marks.js` holds the state drawings), so check the whole list, not one file. The manifest is not signed: it shows damage, not who made it.
