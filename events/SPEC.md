# Space Child interface events, v0.1

An event says that one thing on the screen came into one state at one time. This file is the format. The JSON Schema is `event.schema.json`; `format.mjs` checks every rule here, and reads the ids from `source/`, so a renamed sigil or glyph stops it. The schema holds the fields, their types and their lists. It does not hold the rules that tie one field to another (progress only with running and in hundredths; attempt, queue, reason and act only with their states), nor canonical form; for those `format.mjs` is the check.

**Status: experimental.** Nothing reads or writes this format in a live app yet. The only data in it is made up by `generate.mjs`.

## One record per event

A stream is JSON Lines: one record on each line, each line ended by a line break.

| Field | Needed | Holds |
|---|---|---|
| `session` | yes | one sitting of one person: `s` and six digits |
| `workflow` | yes | one piece of work from asked to settled: `w` and seven digits. A workflow stays in one session, on one thing, with one agent |
| `t` | yes | whole milliseconds since the stream began. Never a fraction, never a date. It does not go back from one line to the next |
| `thing` | yes | the sigil whose state this is: `sc.sigil.development` |
| `state` | yes | one of the nine: idle, pending, running, paused, blocked, succeeded, failed, unavailable, unknown |
| `progress` | no | only with `running`: 0 to 1 in hundredths, as the app knows it. Left out when the app does not know |
| `act` | no | the action glyph a person used, when a person caused this event |
| `agent` | no | which worker does the work: `a` and two digits |
| `attempt` | no | only with `pending`: 2 to 9, when this is a new try after a failure |
| `queue` | no | only with `pending`: place in line, 1 to 999 |
| `reason` | no | only with blocked, failed or unavailable: one of conflict, denied, error, needs_approval, needs_input, offline, quota, timeout |

No other field is allowed. There is no free text, no name and no address in an event.

- **thing** is any sigil except a sealed one. The sealed sigil takes no state, so it is never the thing of an event. In v0.1 of the drawings only Development has its own state ring; for the others an app shows the state glyph, such as `sc.glyph.state.running`, beside the sigil. A state can be reported only while that glyph exists.
- **act** and the state it may lead to: `sc.glyph.run` to pending or running, `sc.glyph.pause` to paused, `sc.glyph.stop` to idle. An event without `act` came from the work itself.
- **progress** follows the glyph language: the app gives it, and 1 is still running. Only `succeeded` is finished.

## Canonical form

A line is written with its keys sorted, no spaces, and numbers as JSON writes them (`0.5`, `1`, `12000`). So a record has exactly one text, and reading a line and writing the record again gives the same bytes. A line in any other form is refused.

## The one-field form

Some tools want each event as one name. The rule:

    thing + ".state." + state                     sc.sigil.development.state.running
    and, when act is there, + ".by." + its last part   sc.sigil.development.state.pending.by.run

More examples: `sc.sigil.research.state.paused.by.pause`, `sc.sigil.shopping.state.idle.by.stop`, `sc.sigil.portals.state.unavailable`.

A symbol reads back to `thing`, `state` and `act`, and to nothing else. **The symbol is not the record.** It drops `session`, `workflow`, `t`, `progress`, `agent`, `attempt`, `queue` and `reason`. The symbol together with those fields gives the record back exactly (`joinEvent` in `format.mjs`; the tests do it for every event).

The part after `.state.` is the **shape**: `running`, `pending.by.run`. Patterns that hold for every thing are written in shapes.
