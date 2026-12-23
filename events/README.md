# Events

A small format for what interface marks went through (`SPEC.md`), and a generator that writes made-up streams in it.

**Everything here is invented.** No person and no app was observed. The numbers in `generate.mjs` (how often work fails, how long a person takes to answer) were chosen to look like work, not measured. A result on this corpus says how a tool handles this kind of stream. It says nothing about real people.

## Make the corpus

Node 22.18 or later, nothing to install:

```bash
node events/generate.mjs --size small --out events/out    # about 5,000 training events
node events/generate.mjs --size full --out events/out     # about 200,000
node events/symbols.mjs events/out/train.jsonl events/out/train.sym.jsonl --by workflow
node --test tests/events.test.mjs
```

The corpus is not in the repository. The generator, the seed (1) and the hashes in `corpus.lock.json` are, and the generator says whether what it wrote matches them. `--seed N` gives another corpus, which has no lock.

| File | small | full | Holds |
|---|---|---|---|
| `train.jsonl` | 5,002 events, 0.6 MB | 200,040 events, 25.7 MB | exact records |
| `validation.jsonl` | 1,013 events, 0.1 MB | 20,019 events, 2.6 MB | exact records |
| `test.jsonl` | 1,029 events, 0.1 MB | 20,018 events, 2.6 MB | exact records |
| `drift.jsonl` | 2,007 events, 0.3 MB | 40,005 events, 5.1 MB | exact records, with a change half way |
| `labels.jsonl` | 1,366 workflows, 0.3 MB | 42,028 workflows, 8.3 MB | the pattern planted in each workflow |
| `truth.json` | 33 KB | 39 KB | patterns, motifs, counts for each stream, the change |

## The splits are sealed

Each stream is generated on its own, with its own time starting at zero, and the session and workflow numbers run on from one stream to the next. No session and no workflow is in two streams. A test proves it for both sizes.

What is shared is the way of behaving: the same things, agents and odds. That is the point of a held-out stream. It is not a test of new behaviour; `drift.jsonl` is.

## What is planted

A workflow always starts with a person asking (`pending.by.run`). Then one of ten patterns, chosen with odds that differ from thing to thing:

| Pattern | What happens |
|---|---|
| straight | runs and succeeds |
| retry | fails once, tries again, succeeds |
| gave_up | fails three times and stops |
| pause_resume | a person pauses it, then runs it again |
| blocked_answered | waits for a person, gets the answer, finishes |
| blocked_stopped | waits for a person, who stops it |
| unavailable_back | cannot be reached at first, then runs |
| cancelled | a person stops it while it runs |
| lost | rare: goes out of reach and its state is never learned |
| flap | rare: out of reach three times, then fails |

About one workflow in six waits in a queue first, and about one success in eight is cleared to idle later. Things differ: Development always has three running steps and fails often, Shopping has one step and often waits for a person, Research runs long and does not know its progress. One to four agents work in a session, and their events mix in time. Between bursts of work there are gaps from seconds to many hours.

`truth.json` lists twelve **motifs**, short runs of shapes such as `failed, pending, running`, and how often each stands inside a workflow in each stream. The counts are made by searching the finished workflows, and a test checks them against what each pattern must contain. A run of events that crosses from one workflow into another was not planted: the mixing in time is noise.

## The change in `drift.jsonl`

The first half behaves like the other streams. Then there is a clean cut: the first changed session starts after every earlier event. `truth.json` gives the time, the line, the session and the workflow where it starts. After it:

1. Development fails and retries far more often (a change of rate).
2. Most workflows that wait for a person now time out: `blocked` is followed by `failed`, which never happens before (a change of order).
3. Two sigils, Hardware and Web3, and five agents appear for the first time (new symbols). `drift.new_symbols` lists every symbol not in the other three streams. In the small corpus that list also holds a few rare symbols of old things that the small streams happened not to contain.
4. Every running step takes twice as long. Only `t` shows it: the symbols are the same.

`test.jsonl` has no change and serves as the comparison.

## Exact records

Every line is canonical JSON, so the record gives its own line back, byte for byte. The one-field form does not: use `joinEvent(symbol, rest)` to rebuild. With `KUTE_BIN` set to a `kute` program, one more test packs a stream into KUTE's events container and checks that the same bytes come out.

## Limits

- The workflows come from ten fixed patterns. Real work is messier.
- Times are drawn evenly from ranges. Real waits have longer tails.
- A session's agents never run two workflows at once.
- The format has no field for who the person is, on purpose.
