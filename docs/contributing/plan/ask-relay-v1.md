# Plan — ask-relay-v1

> Source: design doc `docs/contributing/design/ask-relay-v1.md` · Rulings R-743, R-744, R-745, R-746,
> R-747, R-748, R-749, R-750, R-751 (all nine design choices settled as recommended)
> The plan is the implementation script AND the knowledge handoff. Part agents start
> with zero context: whatever a part block omits is paid later as agent rediscovery.
> `plan-lint.sh` enforces the schema below — the plan phase cannot close without it.

## Sizing rules

- Every part costs a full agent lifecycle (spin-up, zero-context rebuild, gate) — it
  must earn it. No standalone test-only parts for FEATURE code: coverage/interop/property
  tests fold into the implementation part whose code they exercise. EXCEPTION:
  test-infra-only and docs-only parts (tooling config, test helpers, fixtures,
  harness/ADV/property suites, docs/prose) with no `src/` delta ARE standalone — they
  have no implementation part to fold into.
- A part that would be a pure test pass over already-landed code merges into its
  neighbour.
- A part should land in ~100 tool calls. More than ~5 RED→GREEN cycles, or more than 6
  files in its `### Context` block, is two parts. What counts is a backticked path:
  backtick the files the part CREATES or EDITS, and write read-only reference paths in
  plain text.

## Requirement map

| Req | Delivered by |
|---|---|
| S1 op other than ask refused | Part 6 (`requestProblem` rows, in-process), Part 7 (ported bin row `op answer is refused`) |
| S2a tokens read once from a 0600 file in a 0700 dir | Part 1 (ported config rows), Part 6 (config read once in `main`) |
| S2b config under a `.git` ancestor refused | Part 1 (new RED → GREEN) |
| S2c no token from env; slack without `--config` refuses | Part 6 (default adapter row), Part 7 (bin row with `SLACK_BOT_TOKEN` set) |
| S3 hook prints nothing on any failure, exits 0 | Part 8 (ported rows + new rows) |
| S4 only PreToolUse relays AskUserQuestion | Part 2 (answer-mapping row), Part 8 (hook GUARD row, zero connections) |
| S5a only allow-listed authors count | Part 2 (core `authorise`), Part 3 (relay bot-own-post row), Part 5 (slack bot reply row) |
| S5b `kind:"permission"` refused | Part 6 (`requestProblem` row), Part 7 (bin refusal row) |
| S6 nothing replayed at start | Part 7 (ported journal and SIGKILL-restart rows) |
| S7 control-character keys refused; log text one line | Part 6 (key rows, `oneLine`, logged adapter error), Part 7 (ported refusal rows) |
| S8 lane comes from the socket | Part 7 (ported forged-channel row) |
| S9 `--setting-sources user` | Part 10 |
| F1 relay imports only relay modules and `node:` | Part 1 (boundary test, guards every later part) |
| F2 socket path over 104 bytes refused | Part 6 |
| F3 `relay.sh start` | Part 10 |
| F4 `relay.sh stop` | Part 10 |
| F5 `relay.sh session` + settings file | Part 9 (refusals, file), Part 10 (launch) |
| F6 settings shape | Part 9 |
| F7 unquotable hook path refused | Part 9 |
| F8 no AskUserQuestion hook in hooks.json | Part 10 (GUARD row in `test/hooks.test.js`) |
| F9 no token, no network under ci.sh | every part (canned adapter, fake Slack on 127.0.0.1, stub `claude`); suites enumerated by the existing `run_suite engine engine/test engine` line |
| F10 guide, spec, README row, CHANGELOG line | Part 11 |

## Decision candidates

Plan-level choices the design leaves open. The parts below are written to the recommendation;
a different ruling changes only the part named.

| # | Choice | Alternatives | Recommendation | If another is ruled |
|---|---|---|---|---|
| 1 | Where the three adapter-failure daemon tests run (start rejects, post rejects, client drops mid-post) | (a) in-process in `daemon-main.test.js`, through an injected `io.createAdapter` and `io.timers`; (b) bin tests with a `--import` preload stubbing global `fetch`/`WebSocket` under `--adapter slack`; (c) a hidden canned flag that slows or fails posts | (a): Stryker's per-test coverage sees them; no test-only production flag | (b): Part 6 drops those rows and Part 7 ports the spike's preload helper against the Slack Web API paths |
| 2 | `authorise` signature once only questions exist | (a) `authorise(authorId, { allowList, botId })`; (b) keep the unused `kind` first argument | (a): no caller passes another kind | (b): Part 2 keeps the ported calls as they are and keeps a `kind === 'question'` check |
| 3 | "Live socket" check in `relay-session` | (a) a `connect` probe bounded at 1 s; (b) the path exists and is a socket | (a): a socket file left by a killed daemon is not live | (b): Part 9 drops the probe row and checks `statSync(path).isSocket()` |
| 4 | Daemon on SIGTERM | (a) the bin closes every server (Node unlinks the socket files) and exits 0; (b) default signal death, socket files left behind | (a): `relay.sh session` then refuses a stopped relay at once | (b): Part 7 drops its SIGTERM row; Part 9's probe alone catches stale files |
| 5 | The spike's manifest-shape test, once the manifest moves into the guide | (a) a root test reads the guide's YAML fence; (b) dropped | (a): keeps the scope list checked | (b): Part 11 creates no test file |

## Shared conventions (bind every part)

Read this block before your part. Your part's `### Context` adds the specifics.

**Tools.** A user hook rewrites bare `grep`, `cat`, `ls`, `wc`, `head`, `tail`, `git` into `rtk …`:
always call `/usr/bin/grep`, `/bin/cat`, `/bin/ls`, `/usr/bin/wc`, `/usr/bin/head`, `/usr/bin/tail`,
`/usr/bin/git`. Read spike files ONLY through `/usr/bin/git cat-file -p f81e21a:<path>` (a craft hook
refuses `git show`/`git diff` without `--no-ext-diff`). To study a spike file, dump it into a
`mktemp -d` dir outside the worktree and read ranges there. Never read the spike worktree
(`../craft-autonomy-ask-relay-spike`), never touch or read `~/.craft-relay`, never start a `claude`
session, never call a Slack API. Never read anything under `spike/autonomy/driver/` or
`spike/autonomy/probes/`.

**Port recipe.** Materialise the spike object at its shipped path, then apply the part's delta list:

```bash
/usr/bin/git cat-file -p f81e21a:spike/autonomy/relay/<name>.mjs > engine/src/relay/<name>.js
/usr/bin/git cat-file -p f81e21a:spike/autonomy/relay/<name>.test.mjs > engine/test/relay/<name>.test.js
```

Deltas common to every ported file: rename every `.mjs` import to `.js`; fix relative paths (a
suite in `engine/test/relay/` imports `../../src/relay/<name>.js`, one in
`engine/test/relay/adapters/` imports `../../../src/relay/adapters/<name>.js`); delete every
comment that names the spike, a driver, a probe or a question id (`Q1.4`, `driver-owned`,
`probe only`); replace every `mkdtempSync(join(tmpdir(), '…'))` that may hold a socket by
`mkdtempSync('/tmp/r-')`.

**Repo rules the tests enforce.**
- `test/source-hygiene.test.js` scans `engine/src`, `engine/bin`, `scripts`, `hooks` WHOLE-LINE,
  case-insensitively, for `\b(ADR-?\d+|P\d+|Part\s+\d+|backlog\s*#\d+|DC-\d+|R-\d{3,})\b` and
  case-sensitively for `\b[RTF]\d+\b`; test trees (`engine/test`, `test`) in comments and test
  titles only, without the `[RTF]\d+` token. So: no requirement id (`S1`, `F2`), no `P11`, no
  `p1` literal, no ruling id anywhere in shipped code; none of `P\d+`, `Part N`, `R-nnn` in a
  test title or comment. `engine/src` also bans the words `stryker`, `mutation`, `mutant`,
  `dependency-cruiser`, `github`, `gh`, and file names ending `-claude.js`.
- No `/Users/…` or `/home/…` path anywhere tracked (placeholders only: `<home>`, `<relay-home>`,
  `<member-id>`, `<channel-id>`, `xoxb-…`).
- `stub-lint` (ci.sh, touched `.js`/`.sh` outside test dirs) flags the words TODO, FIXME, HACK,
  XXX, PLACEHOLDER, STUB in source: do not write them in `engine/src`, `engine/bin` or
  `scripts/relay.sh`, even in a comment.
- No suppression directive of any kind; no swallowed error (a `catch` handles, logs with
  context, or rethrows).

**Test house style.** `node:test` (`describe`/`it` as the spike uses), `node:assert/strict`,
Given/When/Then titles, `// Arrange` `// Act` `// Assert` bodies, a `sut` variable. Titles are
plain ASCII: write control characters, U+2028, U+2029, NEL inside the body as escapes
(`'k '`), and describe them in words in the title. Stryker's tap runner breaks on a raw
invisible character in a title.

**Sockets and processes.** Unix socket paths are cut at 104 bytes on macOS: roots come from
`mkdtempSync('/tmp/r-')`, never `os.tmpdir()`; lane ids in tests are at most 8 characters.
Every spawned daemon and every in-process server is closed or killed in `after`/`afterEach`
(also on failure); `rmSync(root, { recursive: true, force: true })` there too. Relay tests spawn
plain `node` and `bash` only, never `node --test`.

**Mutation coverage.** Stryker mutates `engine/src/**/*.js` with per-test coverage; code that
runs only in a spawned child is invisible to it. Every verdict and branch of a module under
`engine/src/relay` needs an in-process test on that module.

**Bins.** Never call `process.exit` after writing to stdout (it truncates a piped stream): set
`process.exitCode`. Relay bins import only `../src/relay/*`, so they do not use `isEntryPoint`.
`engine/test/bin-entry-symlink.bin.test.js` runs every `engine/bin/*.js` with argv `/nonexistent`
through a symlink and needs a non-zero exit or some output.

**Gate.** While working: `cd engine && node --test 'test/relay/**/*.test.js'` (quote the glob:
`node --test <dir>` fails on Node 22.22). Once before the commit, from the worktree root:
`nice -n 19 bash scripts/ci.sh > "$(mktemp)" 2>&1; echo $?` with the temp path kept, then read
only its tail and failing lines. Never loop ci.sh. Known flake, not yours:
`engine/test/guards/shell-git-invocations.test.js` (3000 ms wall clock under high load) — if it
is the only failure, wait for `uptime` to drop and re-run ci.sh once.

**Commit.** Only on a green gate. Stage your own files by explicit path
(`/usr/bin/git add <paths>`), never `-a`/`-A`; one-line message through `/usr/bin/git commit -m
"<message>"`; no body, no trailer, no session or tool reference.

## Part 1 — Lane table, private config loader and the relay import boundary

### Context
Creates:
- `engine/src/relay/lanes.js` — spike lanes.mjs, no delta. Export `parseLaneTable(text)` → `Map<id, { id, project, task }>`; throws `lane table refused: <reason>` on a duplicate id, a shared project/task, a row under 3 fields, an id outside `/^[a-z0-9][a-z0-9-]{0,62}$/`, or no rows.
- `engine/test/relay/lanes.test.js` — the `describe('lane table', …)` block of spike daemon.test.mjs (lines 89–123: one parse row, five refusal rows), importing ../../src/relay/lanes.js.
- `engine/src/relay/config.js` — spike config.mjs with the deltas below. Export `loadConfig(path, adapterName)` → frozen config; throws `config refused: <reason>`, never quoting a token.
- `engine/test/relay/config.test.js` — spike config.test.mjs with the deltas below.
- `engine/test/relay/import-boundary.test.js` — new (F1).

config.js deltas: SCHEMAS keeps `canned: { allowList: isNonEmptyList }` and `slack: { appToken: prefixed('xapp-'), botToken: prefixed('xoxb-'), projects: isStringMap, allowList: isNonEmptyList }`; delete the `zulip` schema, every `owner` key, `isNonEmptyStringMap` (only zulip used it); `OPTIONAL = { slack: ['projects'] }`; `normalise` keeps only the `allowList` → `String` mapping. Then (cycle 3) a `.git` ancestor check: walk from `dirname(path)` up to the filesystem root; an `existsSync(join(dir, '.git'))` hit (file or directory) throws `config refused: inside a git work tree`. Check order in `loadConfig`: unknown adapter, file mode, dir mode, git ancestor, parse, validate.

config.test.js deltas: `FIXTURES` drops `zulip` and the slack `owner`; delete the tests "Given a zulip http site, …" and "Given a zulip config mapping no project, …"; "Given numeric ids, When loaded, Then allowList and owner are strings" becomes "Given numeric ids, When loaded, Then allowList holds strings" over `{ ...FIXTURES.slack, allowList: [7] }` with `'slack'`, asserting only `['7']`; in "Given any refusal, When read, Then it never contains the secret" destructure `{ allowList, ...rest }` instead of `{ owner, ...rest }` (the refusal must still happen). Config test files are not sockets: their `tmpdir()` roots may stay.

Import boundary model: test/architecture-boundaries.test.js lines 51–53 hold the three specifier regexes (from-clause, side-effect import, dynamic `import('…')`). This suite is ESM like the rest of engine/test.

Reference (read-only): spike objects spike/autonomy/relay/lanes.mjs, config.mjs, config.test.mjs, daemon.test.mjs at f81e21a. Tool rule: `/usr/bin/…` binaries only, spike via `/usr/bin/git cat-file -p f81e21a:<path>`; see Shared conventions.

### TDD steps
1. RED — create `engine/test/relay/import-boundary.test.js`:
   - "Given the relay sources and relay bins, When their import specifiers are read, Then each starts with node: or resolves inside engine/src/relay": walk `engine/src/relay` recursively (`*.js`) plus `engine/bin/relay-*.js` (zero bins is allowed today); for each specifier, accept `node:*`, or a `./`/`../` specifier whose `resolve(dirname(file), spec)` starts with the absolute `engine/src/relay` dir plus `/`; collect offenders as `file: spec`; assert `[]`.
   - "Given engine/src/relay, When enumerated, Then it holds at least one module" (assert length > 0).
   Fails: `readdirSync` throws ENOENT, engine/src/relay does not exist.
   RED — create `engine/test/relay/lanes.test.js` (ported block). Fails: module `../../src/relay/lanes.js` not found.
2. GREEN — materialise `engine/src/relay/lanes.js`. Both suites pass.
3. RED — materialise `engine/test/relay/config.test.js` and apply its deltas. Fails: `../../src/relay/config.js` not found.
   GREEN — materialise `engine/src/relay/config.js` and apply the schema/owner deltas.
4. RED — add to config.test.js: "Given a .git entry two levels above the config dir, When loaded, Then it is refused as inside a git work tree": root = `mkdtempSync(join(tmpdir(), 'cfg-'))`, `writeFileSync(join(root, '.git'), 'gitdir: x\n')`, config at `join(root, 'a', 'conf', 'secrets.json')` (dir 0700, file 0600, valid slack fixture); assert the refusal matches `/inside a git work tree/`. Fails: the loader returns the frozen config.
   GREEN — add the ancestor walk in `loadConfig`.
5. REFACTOR — small named helpers (`assertOutsideRepository`), no function over 20 lines.

### Gate
`cd engine && node --test 'test/relay/**/*.test.js'`, then once `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?` from the worktree root (read the tail only).

### Commit
`feat(relay): lane table, private config loader and import boundary`

## Part 2 — Reply grammar, authority and hook answer mapping

### Context
Creates:
- `engine/src/relay/core.js` — spike core.mjs minus permission code. Exports kept: `AUTHORITY`, `EXPIRED_NOTICE`, `ALREADY_ANSWERED_PREFIX`, `REPLY_GRAMMAR`, `UNROUTABLE_NOTICE`, `authorise`, `openAsk`, `expire`, `isSettled`, `settle`, `parseReply`. Delete `PERMISSION_GRAMMAR`, `DECISIONS`, `parseDecision`. `authorise` becomes `authorise(authorId, { allowList, botId })` (decision candidate 2): bot id → `AUTHORITY.OWN`; `allowList.map(String).includes(String(authorId))` → `ALLOWED`; else `IGNORED`.
- `engine/test/relay/core.test.js` — spike core.test.mjs: fixture `authority = { allowList: ['u1', '7'], botId: 'bot' }`; every `sut('question', x, …)` call loses its first argument; delete "Given a permission ask, When a listed non-owner answers, Then it is ignored", "Given a permission ask, When the owner answers, Then it is allowed", and the whole `describe('parseDecision', …)`; drop `parseDecision` from the import list.
- `engine/src/relay/answer-mapping.js` — spike answer-mapping.mjs minus permission code. Exports kept: `MULTI_SELECT_SEPARATOR`, `isRelayable`, `dedupeKey`, `askBody`, `toAskHookOutput`. Delete `askKind`, `ACTION_FIELDS`, `actionOf`, `toPermissionHookOutput`. `isRelayable = (payload) => payload.tool_name === 'AskUserQuestion' && payload.hook_event_name === 'PreToolUse'` (comment why: a PermissionRequest for the ask is raised when its hook timed out, and an allow there would release the question unanswered). `askBody = (payload) => ({ questions: payload.tool_input.questions.map(toQuestion) })`. `dedupeKey(payload)` returns the session id, a colon, and the first 16 hex characters of the sha256 of `JSON.stringify(askBody(payload))` (keep the "content-keyed, not tool_use_id-keyed" comment).
- `engine/test/relay/answer-mapping.test.js` — spike answer-mapping.test.mjs: drop `toPermissionHookOutput` from imports; delete "Given two permission asks for different actions, …", "Given two permission asks differing only in content, …", "Given a Write permission ask, …", "Given a Bash permission ask, …", "Given a permission verdict, When mapped, Then only behavior is returned", "Given an unknown verdict, When mapped, Then it denies". Keep the S4 row "Given a PermissionRequest for AskUserQuestion after the ask hook expired, When checked, Then it is not relayed".

Reference (read-only): spike core.mjs, core.test.mjs, answer-mapping.mjs, answer-mapping.test.mjs at f81e21a. Tool rule: `/usr/bin/…` binaries only, spike via `/usr/bin/git cat-file -p`; see Shared conventions. The F1 boundary test from Part 1 now also scans these modules (they import only `node:crypto`).

### TDD steps
1. RED — materialise and edit `engine/test/relay/core.test.js`. Fails: `../../src/relay/core.js` not found.
   GREEN — materialise `engine/src/relay/core.js`, apply the deletions and the `authorise` signature.
2. RED — materialise and edit `engine/test/relay/answer-mapping.test.js`, and add "Given a PermissionRequest for a Bash call, When checked, Then it is not relayed" (`{ ...askPayload(), tool_name: 'Bash', hook_event_name: 'PermissionRequest' }` → `false`). Fails: `../../src/relay/answer-mapping.js` not found.
   GREEN — materialise `engine/src/relay/answer-mapping.js` with the deltas.
3. REFACTOR — none expected beyond removing now-unused helpers; the boundary test stays green.

### Gate
`cd engine && node --test 'test/relay/**/*.test.js'`, then once `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?` from the worktree root.

### Commit
`feat(relay): reply grammar, authority and hook answer mapping`

## Part 3 — Ask lifecycle and the canned adapter

### Context
Creates:
- `engine/src/relay/relay.js` — spike relay.mjs minus permission and pending code. Signature `createRelay({ adapter, authority, log, now = Date.now, timers = GLOBAL_TIMERS })` → `{ ask, startHeartbeat }`; exports `EXPIRY_GRACE_S = 120`, `HEARTBEAT_S = 60`. Deltas: delete the `writePending` import, `stateDir`, `openByLane`, `publishPending`, `markOpen` (`track` no longer calls it; `evict` keeps only the identity check and `entries.delete`), `PERMISSION_VALUES`; `questionCount` → `request.body.questions.length`; `isValidValue` keeps only the options check; `interpretText` keeps only the `parseReply` branch; `hookReply` keeps only the answers/authors object; the grammar notice is always `REPLY_GRAMMAR`; the `post …` log line drops the ` tool=` suffix (keep `post key=<k> lane=<id> kind=<kind> postAt=<at> sentAt=<iso>`: Part 7's bin tests grep it); `authorise(candidate.authorId, policy)` (Part 2's signature); drop `PERMISSION_GRAMMAR` and `parseDecision` imports. The AskPort typedef comment stays, minus permission wording.
- `engine/test/relay/relay.test.js` — spike relay.test.mjs with the deltas below.
- `engine/src/relay/adapters/canned.js` — spike adapters/canned.mjs: `createCannedAdapter({ delayS, choice, script = {} })`; delete `permissionVerdict`, the permission branch of `candidatesOf` (it maps `body.questions` only), the never-resolving wait, `history` and its `record` map; `settle` and `notice` become `async () => {}`; header comment: tokenless adapter for dry runs, answers each question after a fixed delay by script or option index, selected only by an explicit `--adapter canned`.
- `engine/test/relay/adapters/canned.test.js` — new (the spike's only canned test read `history`, which is cut).

relay.test.js deltas:
- Replace the `permission` fixture by `const oneQuestion = { key: 'sid:p', kind: 'question', body: { questions: [{ question: 'Go?', options: ['allow', 'deny'], multiSelect: false }] } };` and rename every use. Existing pushes `{ questionIndex: 0, value: 'allow', authorId: 'boss', … }` stay valid labels.
- `setup` default authority `{ allowList: ['u1', 'u2', 'boss'] }`; drop `stateDir` from `setup`, from `createRelay` and from destructurings; remove the now-unused `existsSync`, `readFileSync`, `mkdtempSync`, `tmpdir`, `join` imports.
- Every expected `{ ok: true, decision: 'allow', author: 'chief' }` becomes `{ ok: true, answers: { 'Go?': 'allow' }, authors: { 'Go?': 'chief' } }`.
- Delete: "Given a permission ask, When the owner replies allow in text, …", "Given a permission ask, When an allow-listed non-owner answers, Then it is ignored", "Given a resolved permission, When the same key is asked again, Then it is posted afresh", "Given lane a with one open ask, Then pending/a reads the count and posted time, …".
- Remove the `existsSync(join(stateDir, 'pending', …))` assertions from three tests; retitle "…, the expired notice is posted and the marker is gone" → "…, Then the post is settled expired and the expired notice is posted", and "…Then the second stays open with its marker" → "…Then the second stays open".
- "Given a notice that rejects once on off-grammar text, When a valid reply follows, Then it is delivered": use `twoQuestions`; push `{ text: 'hello there', authorId: 'u1', authorName: 'ann' }` (grammar notice, rejected once), then `{ text: 'Q1: A\nQ2: Y', authorId: 'u1', authorName: 'ann' }`; expect `[{ ok: true, answers: { 'Pick one?': 'A', 'Pick two?': 'Y' }, authors: { 'Pick one?': 'ann', 'Pick two?': 'ann' } }]`, `notice-failed key=sid:k error=chat 503` logged, `calls.notice` empty.

Reference (read-only): spike relay.mjs, relay.test.mjs, adapters/canned.mjs at f81e21a; engine/src/relay/core.js (Part 2). Tool rule: `/usr/bin/…` binaries only, spike via `/usr/bin/git cat-file -p`; see Shared conventions.

### TDD steps
1. RED — materialise and edit `engine/test/relay/relay.test.js`. Fails: `../../src/relay/relay.js` not found.
   GREEN — materialise `engine/src/relay/relay.js` with the deltas.
2. RED — create `engine/test/relay/adapters/canned.test.js` (lane `{ id: 'a', project: 'craft', task: 'task one' }`, `delayS: 0`; collect `for await` over `sut.candidates(await sut.post(lane, ask))`):
   - "Given choice 2 and a single-select question, When its candidates are read, Then one candidate carries label B from author canned at question 0"
   - "Given choice 1 and a multi-select question, When its candidates are read, Then the value is a one-label array"
   - "Given a script naming the question, When its candidates are read, Then the scripted value wins over the index"
   - "Given two questions, When candidates are read, Then each candidate carries its own question index"
   Fails: `../../../src/relay/adapters/canned.js` not found.
   GREEN — materialise `engine/src/relay/adapters/canned.js` with the deltas.
3. REFACTOR — remove any helper left without a caller.

### Gate
`cd engine && node --test 'test/relay/**/*.test.js'`, then once `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?` from the worktree root.

### Commit
`feat(relay): ask lifecycle and canned adapter`

## Part 4 — Slack wire formats and channel provisioning

### Context
Creates:
- `engine/src/relay/adapters/slack-wire.js` — spike adapters/slack-wire.mjs. Imports ../answer-mapping.js and ../core.js. Delete `PERMISSION_ACTION`, `actionLines`, `permissionBlocks`; `firstLine = (ask) => ask.body.questions[0].question`; `renderSlackAsk` blocks = `questionBlocks(ask.body.questions)`; `answerOf` returns `null` after the option and submit checks (no decision branch). Exports kept: `escapeMrkdwn`, `renderSlackRoot`, `renderSlackAsk`, `renderSlackSettled`, `parseSlackEnvelope`.
- `engine/test/relay/adapters/slack-wire.test.js` — spike adapters/slack-wire.test.mjs: `askOf = (payload) => ({ kind: 'question', body: askBody(payload) })`; delete the `permissionAsk` helper, "Given a permission ask with file content, When rendered, …" and "Given a permission button, When parsed, Then the value is allow or deny at question zero".
- `engine/src/relay/adapters/slack-channels.js` — spike adapters/slack-channels.mjs: `people = [...new Set(config.allowList)]`; `createOnce` loses `get` (its only caller was the cut `history`). Exports: `slackFailure`, `createOnce`, `createChannels`.
- `engine/test/relay/adapters/slack-channels.test.js` — spike adapters/slack-channels.test.mjs: `CONFIG = { allowList: ['U-1', 'U-2'] }`; "Given an unmapped project, …Then a public channel of that name is created and each allowed person and the owner invited once" becomes "…Then a public channel of that name is created and each allowed person invited once" with config `{ allowList: ['U-2', 'U-1'], projects: { craft: 'C1' } }` (same expected invites); "Given an owner who is also on the allow-list, When a channel is created, Then they are invited once" becomes "Given a person listed twice on the allow-list, When a channel is created, Then they are invited once" with `{ allowList: ['U-1', 'U-2', 'U-1'] }`, expecting `['U-1', 'U-2']`.

Reference (read-only): spike adapters/slack-wire.mjs, slack-wire.test.mjs, slack-channels.mjs, slack-channels.test.mjs at f81e21a. Tool rule: `/usr/bin/…` binaries only, spike via `/usr/bin/git cat-file -p`; see Shared conventions. Slack identifiers in fixtures stay fake (`U-1`, `C1`).

### TDD steps
1. RED — materialise and edit `engine/test/relay/adapters/slack-wire.test.js`, and add "Given a p.allow button press, When parsed, Then it is ack-only" (`interactive({ action_id: 'p.allow', value: 'allow' })` → `{ kind: 'ack-only', envelopeId: 'env-1' }`). Fails: `../../../src/relay/adapters/slack-wire.js` not found.
   GREEN — materialise `engine/src/relay/adapters/slack-wire.js` with the deltas.
2. RED — materialise and edit `engine/test/relay/adapters/slack-channels.test.js`. Fails: module not found.
   GREEN — materialise `engine/src/relay/adapters/slack-channels.js` with the deltas.
3. REFACTOR — none expected.

### Gate
`cd engine && node --test 'test/relay/**/*.test.js'`, then once `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?` from the worktree root.

### Commit
`feat(relay): slack wire formats and channel provisioning`

## Part 5 — Slack adapter over Socket Mode, routing, and the fake Slack helper

### Context
Creates:
- `engine/test/relay/helpers/fake-slack.js` — spike adapters/fake-slack.mjs verbatim (export `startFakeSlack`; binds 127.0.0.1; records `calls`, `acks`; `sendEnvelope`, `seedReplies`, `dropSocket`, `close`, `apiBase`). Test helper, not a suite, outside the mutated tree.
- `engine/src/relay/adapters/routing.js` — spike adapters/routing.mjs: `createSubscribers({ name, now, log })` (the `takesText` option is deleted; `isRoutable = openHere.length <= 1`). Export `LATE_ANSWER_WINDOW_S = 900`.
- `engine/src/relay/adapters/slack.js` — spike adapters/slack.mjs: `createSubscribers({ name: 'slack', now, log })`; delete `history`; imports ./routing.js, ./slack-channels.js, ./slack-wire.js. Signature unchanged: `createSlackAdapter({ config, lanes, log, apiBase, fetchImpl = fetch, WebSocketImpl = globalThis.WebSocket, reconnectDelayMs, now })`.
- `engine/test/relay/adapters/slack.test.js` — spike adapters/slack.test.mjs with the deltas below.

slack.test.js deltas:
- Imports: ../../../src/relay/adapters/slack.js, ../../../src/relay/adapters/routing.js, ../helpers/fake-slack.js, ../../../src/relay/core.js, ../../../src/relay/relay.js; drop `readFileSync`, `mkdtempSync`, `rmSync`, `tmpdir`, `join` once unused.
- `CONFIG` drops `owner`.
- Delete "Given a lane with a root, When history is read, Then it returns the thread replies", "Given a sole open permission, When the owner types allow, Then it gets an unroutable candidate", "Given an ask in a new channel, When history is read, Then it comes from that channel", the `PERMISSION` constant, and the whole `describe('slack manifest', …)` (Part 11 checks the manifest in the guide).
- "Given an open question and a later open permission, When the owner types 1, Then …" becomes "Given two open questions, When an allowed author types 1, Then the newest ask gets an unroutable candidate and the adapter posts nothing itself": `const older = await openAsk(ASK); const newest = await openAsk(ASK);`, same assertions with `older`/`newest`.
- "Given two open asks, When text typed while the socket was down is caught up, …": both asks `openAsk(ASK)`; `permission` → `newest`.
- `relayOverAdapter`: no `stateDir`; `createRelay({ adapter: { ...sut, post }, authority: { allowList: ['U-1'] }, log: … })`; `relayWithTwoAsks` drops its `rmSync`.

Reference (read-only): spike adapters/slack.mjs, routing.mjs, fake-slack.mjs, slack.test.mjs at f81e21a; engine/src/relay/relay.js and core.js. Tool rule: `/usr/bin/…` binaries only, spike via `/usr/bin/git cat-file -p`; see Shared conventions. No token, no network: the fake Slack is the only endpoint; the afterEach token-leak assertion stays.

### TDD steps
1. RED — create `engine/test/relay/helpers/fake-slack.js`, then materialise and edit `engine/test/relay/adapters/slack.test.js`. Fails: `../../../src/relay/adapters/slack.js` not found.
2. GREEN — materialise `engine/src/relay/adapters/routing.js` and `engine/src/relay/adapters/slack.js` with the deltas. The S5a row "Given a thread reply from the bot, When it arrives, Then nothing is yielded but the envelope is acked" passes here.
3. REFACTOR — drop anything the cut `history` and `takesText` left unused.

### Gate
`cd engine && node --test 'test/relay/**/*.test.js'`, then once `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?` from the worktree root.

### Commit
`feat(relay): slack adapter over socket mode`

## Part 6 — Daemon main: request refusals, start refusals, lane sockets

### Context
Creates:
- `engine/src/relay/daemon-main.js` — the spike daemon.mjs top-level script turned into importable functions. Exports:
  - `ASK_KINDS = Object.freeze(['question'])`, `MAX_SOCKET_PATH_BYTES = 104`.
  - `oneLine(text)` — every `/[\p{Cc}  ]/gu` match becomes a space.
  - `requestProblem(request)` → reason string or `null`: `request must be an object` · `only ask is accepted` · `key must be a non-empty string` · `key must hold no control character` · `kind must be one of question` · `body must be an object` · `question needs questions each with a question and options`. (The spike's permission body branch is deleted.)
  - `socketPathProblem(sockDir, lanes)` → `lane <id>: socket path is <n> bytes, over 104` for the first lane whose join(sockDir, id + '.sock') exceeds 104 bytes (`Buffer.byteLength`), else `null`.
  - `main(argv, io)` → `Promise<{ code: 0, close: () => Promise<void> } | { code: 1 }>`. `io = { stderr, createAdapter?, timers?, now? }`. Refusal writes `relay: refused to start: <reason>\n` to `io.stderr` and resolves `{ code: 1 }`.
- `engine/test/relay/daemon-main.test.js` — new, in-process.

`main` flow:
1. `parseArgs({ args: argv, options, allowPositionals: false })` inside try (a positional such as /nonexistent refuses). Options: `adapter` (default `'slack'`, R-750), `lanes`, `sock-dir`, `state`, `config`, `heartbeat-s` (default `String(HEARTBEAT_S)`), `canned-delay-s` (default `'60'`), `canned-choice` (default `'1'`), `canned-script`. `--lanes`, `--sock-dir`, `--state` are required (`--lanes, --sock-dir and --state are required`). The process env is never read (S2c).
2. Lanes: `parseLaneTable(readFileSync(lanes))`, refuse on error.
3. `socketPathProblem` → refuse (F2), before any directory is created.
4. Authority: no `--config` and adapter not `canned` → refuse `adapter <name> requires --config`; with `--config` → `loadConfig(config, adapter)` (refuse on error); canned without config → `{ allowList: ['canned'] }`.
5. `mkdirSync` state and sock dir `{ recursive: true, mode: 0o700 }`, `chmodSync(sockDir, 0o700)`.
6. `log(line)` appends `${new Date(now()).toISOString()} ${oneLine(line)}\n` to `<state>/relay.log` (`{ mode: 0o600 }`).
7. `adapter = (io.createAdapter ?? defaultCreateAdapter)(args.adapter, { config: authority, lanes, log, args })`, refuse on throw. Default factory: `slack` → `createSlackAdapter({ config, lanes, log })`; `canned` → `createCannedAdapter({ delayS: Number(args['canned-delay-s']), choice: Number(args['canned-choice']), script: args['canned-script'] ? JSON.parse(readFileSync(args['canned-script'], 'utf8')) : {} })`; else throw `unknown adapter <name>`.
8. `await adapter.start?.()`, refuse with the error message on rejection.
9. `relay = createRelay({ adapter, authority, log, now: io.now, timers: io.timers })` (undefined keeps relay.js defaults; `timers` arrives in cycle 5).
10. Listen every lane: a promise per lane that removes an existing path (`if (existsSync(path)) rmSync(path)`), creates the server with the spike's `handle(relay, lane)`, chmods the socket 0600 in the listen callback and resolves; any throw or server `error` rejects with `lane <id>: <message>`. Await them with `Promise.allSettled` (a fast rejection must not leave a lane still binding); on any rejection close every server that did listen (Node unlinks its socket file), `await adapter.stop?.()`, refuse with the first rejection's reason.
11. `stopHeartbeat = relay.startHeartbeat(Number(args['heartbeat-s']))`; log `listening adapter=<a> lanes=<n> sock-dir=<dir> pid=<pid>` (after every socket exists).
12. Return `{ code: 0, close }`; `close` stops the heartbeat, closes every server (awaited), `await adapter.stop?.()`.

Serving is the spike's `socketWaiter`, `parseRequest`, `refuseRequest` (logs `refused-request reason=<r>`), `serve`, `handle` (one request per connection), unchanged apart from `requestProblem`.

Reference (read-only): spike daemon.mjs and daemon.test.mjs at f81e21a; engine/src/relay/{lanes,config,relay}.js, engine/src/relay/adapters/{slack,canned}.js. Tool rule: `/usr/bin/…` binaries only, spike via `/usr/bin/git cat-file -p`; see Shared conventions. Test roots: `mkdtempSync('/tmp/r-')`; every started daemon is `close()`d in `afterEach`. Clients: `node:net` `connect`, one JSON line, read one reply line. Injected adapter shape: `{ name, botId: undefined, start, stop, post, candidates, settle, notice }`.

### TDD steps
1. RED — `describe('requestProblem')`, one row per case, title "Given <case>, When checked, Then the problem is <reason or none>": a well-formed one-question ask → `null`; `null`, `[]` → object; `{ op: 'answer', key: 'k' }` → `only ask is accepted`; missing key, empty key; keys holding a forged heartbeat line (`'k\n2999-01-01T00:00:00.000Z heartbeat open=1\n'`), NUL, DEL, a C1 control (`\u0085`), U+2028, U+2029 (all escapes) → `key must hold no control character`; kind `order` → `kind must be one of question`; `{ op: 'ask', key: 'k', kind: 'permission', body: { tool: 'Write', action: {} } }` → `kind must be one of question`; missing body; empty questions, empty options, a `null` question, a non-string question text. Fails: `../../src/relay/daemon-main.js` not found.
   GREEN — create `daemon-main.js` with `ASK_KINDS`, `requestProblem` and its helpers.
2. RED — "Given text holding a newline, a U+2028 and a NUL, When made one line, Then each becomes a space". Fails: `oneLine` is not exported.
   GREEN — export `oneLine`.
3. RED — `describe('main refusals')`, each asserting `code` 1, the exact stderr line, and no socket file:
   - "Given an unknown positional argument, When the daemon starts, Then it refuses with exit code 1"
   - "Given no adapter flag and no config, When the daemon starts, Then it refuses because adapter slack requires --config"
   - "Given the adapter name zulip, When the daemon starts, Then it refuses"
   - "Given a socket dir whose lane path exceeds 104 bytes, When the daemon starts, Then it refuses naming the lane and creates no socket dir" (sock dir = `join(root, 'x'.repeat(100))`; assert `existsSync(sockDir) === false`)
   Fails: `main` is not exported.
   GREEN — `main` steps 1–8 (no listening yet).
4. RED — `describe('main with an injected adapter')`:
   - "Given an adapter whose start rejects, When the daemon starts, Then it refuses with the cause and opens no lane socket" (stderr `relay: refused to start: chat down\n`)
   - "Given two lanes, When the daemon has started, Then each socket exists with mode 0600 and relay.log has one listening line for two lanes"
   - "Given an adapter whose post rejects, When an ask arrives, Then the client gets ask failed with the cause" (`{ ok: false, reason: 'ask failed: chat down' }`)
   - "Given an adapter error holding a heartbeat line, When the refusal is logged, Then relay.log gains no line of its own" (reject with `new Error('chat down\n2999-01-01T00:00:00.000Z heartbeat open=1')`; assert no `/^2999-/m`)
   - "Given lane b whose socket path is a non-empty directory, When the daemon starts, Then it refuses naming lane b, removes lane a's socket and stops the adapter" (create `<sock>/b.sock/inner`)
   - "Given a started daemon, When close is called, Then every lane socket is gone and the adapter is stopped"
   Fails: `main` resolves without listening and without `close` (no socket, no reply).
   GREEN — steps 9–12 (without passing `io.timers`), the serving code, and `close` (every `afterEach` needs it to free the servers).
5. RED — "Given an adapter slow to post, When the client drops during the post, Then the ask is orphaned and expires after the grace": post waits 500 ms; `io.timers = { setTimeout: (cb, ms, ...r) => setTimeout(cb, ms === EXPIRY_GRACE_S * 1000 ? 100 : ms, ...r), clearTimeout, setInterval, clearInterval }`; send and destroy at once; poll relay.log (5 s bound) for ` expired key=sid:dropped`; assert ` post key=sid:dropped ` precedes ` orphaned key=sid:dropped`. Fails: `main` ignores `io.timers`, so the grace stays 120 s and the 5 s poll times out.
   GREEN — pass `io.timers` to `createRelay`.
6. REFACTOR — functions ≤ 20 lines (split `main` into `readStartInputs`, `startAdapter`, `listenAll`); no boolean parameters.

### Gate
`cd engine && node --test 'test/relay/**/*.test.js'`, then once `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?` from the worktree root.

### Commit
`feat(relay): daemon main with request and start refusals`

## Part 7 — relay-daemon bin and its ported process suite

### Context
Creates:
- `engine/bin/relay-daemon.js` (mode 100644, run through node): a node shebang line; import main from ../src/relay/daemon-main.js; `const daemon = await main(process.argv.slice(2), { stderr: process.stderr });` then `process.exitCode = daemon.code;`. Then (cycle 2) for `SIGTERM` and `SIGINT`, when `daemon.code === 0`: `await daemon.close()` and `process.exit(0)` — a comment says why: relay grace timers and canned delays would hold the event loop for minutes; nothing is pending on stdout.
- `engine/test/relay/relay-daemon.bin.test.js` — spike daemon.test.mjs with the deltas below.

Port deltas (spawned bin: `fileURLToPath(new URL('../../bin/relay-daemon.js', import.meta.url))`):
- Every root `mkdtempSync('/tmp/r-')`.
- Delete: the `describe('lane table', …)` block (now Part 1's lanes.test.js) and the `parseLaneTable`/`EXPIRY_GRACE_S` imports; `stubbedZulip`; "Given an adapter whose start rejects, …", "Given an adapter whose post rejects, …", the whole `describe('relay daemon client drop', …)` (all three now in-process in Part 6); "Given an open ask on lane a, When it waits for its answer, Then pending/a exists in the state dir"; "Given a pending marker left by a previous daemon, When the daemon has started, Then the marker is gone".
- Remove every `'--canned-permission', 'allow'` argument. `startDaemon` keeps passing `--adapter canned` explicitly (the default is now slack).
- `permissionAsk` → `const sameAsk = { op: 'ask', key: 'sid:same-action', channel: 'craft/test', kind: 'question', body: { questions: [{ question: 'Pick?', options: ['A', 'B'], multiSelect: false }] } };`, renamed at every use.
- Forged-channel row (S8): `{ op: 'ask', key: 'sid:forged', channel: 'b', kind: 'question', body: sameAsk.body }`.
- "Given a decision resolved after its waiter left, …" → "Given an answer resolved after its waiter left, When the same ask returns, Then it is posted afresh, never replayed"; assert `reply.answers` is `{ 'Pick?': 'A' }`.
- "…never lane b's decision" → "…never lane b's answer".
- "Given a pending ask, When the same key arrives with a different action, …" → "…with a different question, Then it is posted afresh, never reattached"; `different` replaces the question text with `'Other?'`.
- Every expected `kind must be one of question,permission` → `kind must be one of question`. In the refusals table delete the two `a permission with no …` rows and add `['a permission ask', { ...wellFormed, kind: 'permission', body: { tool: 'Write', action: {} } }, 'kind must be one of question']`; write the U+2028/U+2029 keys as `'k '`/`'k '`.
- "Given a tool name holding a heartbeat line, …" → "Given a question text holding a heartbeat line, When the ask is logged, Then it starts no log line of its own": a `question([…])` whose single question text is 'Pick?' + FORGED_LINE, options `['A', 'B']`; assert `result.answers` is defined and no `/^2999-/m` line.
- `describe('relay daemon config')`: `runRefused(dir, extraArgs, env = process.env)` passes `env` to `spawn`; "Given --adapter zulip without --config, …" → "Given --adapter slack without --config and slack tokens in the env, When the daemon starts, Then it refuses and opens no lane socket" with `['--adapter', 'slack']`, env `{ ...process.env, SLACK_BOT_TOKEN: 'xoxb-env', SLACK_APP_TOKEN: 'xapp-env' }`, stderr `/relay: refused to start: adapter slack requires --config/`.

Reference (read-only): spike daemon.test.mjs at f81e21a; engine/src/relay/daemon-main.js (Part 6); engine/test/bin-entry-symlink.bin.test.js (this bin refuses /nonexistent with exit 1). Tool rule: `/usr/bin/…` binaries only, spike via `/usr/bin/git cat-file -p`; see Shared conventions. Every spawned daemon is killed in `after`/`finally`, as the spike suite does.

### TDD steps
1. RED — materialise and edit `engine/test/relay/relay-daemon.bin.test.js`. Fails: spawning engine/bin/relay-daemon.js exits on a missing module; `untilExists` times out on the first lane socket.
   GREEN — create `engine/bin/relay-daemon.js` (first four lines above). The S1, S5b, S6, S7, S8 and S2c rows pass.
2. RED — "Given a running daemon, When it receives SIGTERM, Then it exits 0 and its lane sockets are gone" (await `exit`, assert code 0 and `existsSync(sock)` false). Fails: the default signal death exits with signal SIGTERM and leaves the socket files.
   GREEN — add the signal handlers.
3. GUARD — `engine/test/bin-entry-symlink.bin.test.js` passes for relay-daemon.js: the positional `/nonexistent` makes `main` resolve `{ code: 1 }` with a stderr line.
4. REFACTOR — none expected.

### Gate
`cd engine && node --test 'test/relay/**/*.test.js' test/bin-entry-symlink.bin.test.js`, then once `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?` from the worktree root.

### Commit
`feat(relay): relay-daemon bin`

## Part 8 — Hook main and the relay-hook bin

### Context
Creates:
- `engine/src/relay/hook-main.js` — spike hook.mjs as a function. Export `runHook({ stdin, env, stdout, stderr, connect })` → `Promise<void>`, resolved exactly once. Flow: parse `stdin` (string) as JSON (failure → `unparseable stdin`); `isRelayable(payload)` false → resolve with no output at all (S4); `env.RELAY_SOCKET` unset or empty → fall back; request `{ op: 'ask', key: dedupeKey(payload), kind: 'question', body: askBody(payload) }`; `connect(socketPath)`; on `error` fall back with `daemon unreachable (<code>)`; on `connect` write the request line; on the first reply line: parse (failure → `unparseable reply`), `ok !== true` → `daemon refused: <reason>`, `answers` not an object → `reply without answers`, else `stdout.write(JSON.stringify(toAskHookOutput(payload, reply.answers)))`; on `close` before a reply line → `daemon closed without a reply`. Falling back writes `relay-hook: <reason>; falling back to the session prompt\n` to `stderr` and never writes to stdout. The permission branch and `toPermissionHookOutput` are gone.
- `engine/bin/relay-hook.js` — executable (`chmod 755` before `git add`, committed as 100755: the generated settings run it directly):
  a node shebang line; imports readFileSync from node:fs, connect from node:net, runHook from ../src/relay/hook-main.js; one statement `await runHook({ stdin: readFileSync(0, 'utf8'), env: process.env, stdout: process.stdout, stderr: process.stderr, connect });`. No `process.exit` (exit code 0 by draining).
- `engine/test/relay/hook-main.test.js` — spike hook.test.mjs, in-process: `sut = runHook`; a helper builds `{ stdin: JSON.stringify(payload), env, stdout, stderr, connect }` with capture objects (`write(s)` appends) — model: engine/test-helpers/capture-io.js; delete the `TOY` constant and "Given toy.sh, When it launches, Then the settings env holds only RELAY_SOCKET"; result assertions become `stdout === ''` plus the stderr match (no exit code in-process). Servers listen on `join(mkdtempSync('/tmp/r-'), '<name>.sock')` and are closed in `finally`.

Reference (read-only): spike hook.mjs and hook.test.mjs at f81e21a; engine/src/relay/answer-mapping.js. Tool rule: `/usr/bin/…` binaries only, spike via `/usr/bin/git cat-file -p`; see Shared conventions.

### TDD steps
1. RED — materialise and convert `engine/test/relay/hook-main.test.js` (4 rows: RELAY_CHANNEL ignored, RELAY_SOCKET unset, missing socket ENOENT, daemon refuses). Fails: `../../src/relay/hook-main.js` not found.
   GREEN — `hook-main.js` with the spike's behaviour for these rows (parse stdin, relayable check, socket, reply).
2. RED — S3 rows, each asserting stdout `''` and the stderr reason:
   - "Given stdin that is not JSON, When the hook runs, Then it prints nothing and the reason on stderr" (`/unparseable stdin/`)
   - "Given a daemon reply that is not JSON, When the hook runs, Then it prints nothing and the reason on stderr" (`/unparseable reply/`)
   - "Given a daemon reply without answers, When the hook runs, Then it prints nothing and the reason on stderr" (`{ ok: true }`)
   - "Given a daemon that closes without a reply, When the hook runs, Then it prints nothing and the reason on stderr"
   Fails: `runHook` rejects with a SyntaxError / writes `{"hookSpecificOutput":…}` with undefined answers / never resolves (bound each with a 2 s race).
   GREEN — try/catch around both `JSON.parse` calls, the `answers` check, the `close` handler.
3. GUARD — "Given a PermissionRequest for AskUserQuestion and a listening socket, When the hook runs, Then no connection is made and nothing is printed" (server counts connections; assert 0, stdout and stderr `''`). Passes because `isRelayable` (Part 2) is false for that payload.
4. RED — "Given engine/bin/relay-hook.js, When stat'd and read, Then it is executable by its owner and starts with a node shebang" (`statSync(...).mode & 0o100`, first line `#!/usr/bin/env node`). Fails: the file does not exist.
   GREEN — create `engine/bin/relay-hook.js`, `chmod 755`. GUARD: engine/test/bin-entry-symlink.bin.test.js passes for it (empty stdin → stderr reason).
5. REFACTOR — one `fallBack(reason)` closure; no function over 20 lines.

### Gate
`cd engine && node --test 'test/relay/**/*.test.js' test/bin-entry-symlink.bin.test.js`, then once `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?` from the worktree root.

### Commit
`feat(relay): relay-hook bin answers AskUserQuestion from the daemon`

## Part 9 — Session settings writer and the relay-session bin

### Context
Creates:
- `engine/src/relay/session-main.js` — new. Exports:
  - `HOOK_TIMEOUT_S = 86400`.
  - `DEFAULT_HOOK_PATH = fileURLToPath(new URL('../../bin/relay-hook.js', import.meta.url))`.
  - `relayHomeOf(env, home)` → `resolve(env.CRAFT_RELAY_HOME)` when set and non-empty, else `join(home, '.config', 'craft-relay')` (R-751).
  - `hookPathProblem(path)` → `'hook path holds a character the settings cannot quote'` when the path holds a double quote, a dollar sign, a backtick, a backslash or any `\p{Cc}` character, else `null` (refused, never escaped).
  - `buildSettings({ socketPath, hookPath })` → `{ env: { RELAY_SOCKET: socketPath }, hooks: { PreToolUse: [{ matcher: 'AskUserQuestion', hooks: [{ type: 'command', command, timeout: HOOK_TIMEOUT_S }] }] } }` where `command` is the hook path wrapped in double quotes.
  - `main(argv, io, deps = {})` → `Promise<0 | 2>`; `io = { env, stdout, stderr }`; `deps = { hookPath = DEFAULT_HOOK_PATH, home = homedir(), connect = net.connect, probeTimeoutMs = 1000 }`. Flow: exactly one argv entry (else `usage: relay-session <lane>`); relay home; `parseLaneTable(readFileSync(<home>/lanes))` (refuse on error); lane id missing from the table → `lane <id> is not in the lane table`; `hookPathProblem`; socket join(home, 'sock', id + '.sock') must accept a `connect` within `probeTimeoutMs` (decision candidate 3), then destroy the probe → else `lane <id> has no live socket: start the relay first`; write `<home>/sessions/<id>.settings.json` (dir `{ recursive: true, mode: 0o700 }`; write `<file>.tmp` with `{ mode: 0o600 }`, `renameSync`, `chmodSync(file, 0o600)`), content `JSON.stringify(buildSettings(…))`; print the file path and `\n`; return 0. Every refusal: `relay-session: refused: <reason>\n` on stderr, return 2. The lane id is only used after the table lookup, so /nonexistent never builds a path.
- `engine/bin/relay-session.js` — `#!/usr/bin/env node`, imports ../src/relay/session-main.js, `process.exitCode = await main(process.argv.slice(2), { env: process.env, stdout: process.stdout, stderr: process.stderr });`.
- `engine/test/relay/session-main.test.js` — new, in-process (plus one spawned bin row).

Test fixture: `home = mkdtempSync('/tmp/r-')`, `lanes` file `a craft task\n` (mode 0600), a `net.createServer()` listening on `<home>/sock/a.sock` (dir 0700) closed in `afterEach`; `io.env = { CRAFT_RELAY_HOME: home }`; capture objects for stdout/stderr.

Reference (read-only): engine/src/relay/lanes.js; docs/contributing/specs/driver.md (settings env reaches a `--bg` session through `--settings`); hooks/hooks.json (whole-path quoting, R-508). Tool rule: `/usr/bin/…` binaries only; see Shared conventions. No home path in tests: `relayHomeOf({}, '/h')` is the default-home fixture.

### TDD steps
1. RED —
   - "Given CRAFT_RELAY_HOME unset, When the relay home is resolved, Then it is .config/craft-relay under the home dir" and "Given CRAFT_RELAY_HOME set to a relative path, When resolved, Then it is made absolute"
   - "Given lane a with a live socket, When the session settings are written, Then the file is mode 0600 under sessions and holds exactly the socket env and one AskUserQuestion hook" (`deepEqual` the parsed file against `buildSettings` output written out literally: `env.RELAY_SOCKET` = `<home>/sock/a.sock`, `timeout: 86400`, `command` = `"` + hook path + `"`; stdout = path + `\n`; return 0)
   - "Given the default hook path, When read, Then it is absolute and names engine/bin/relay-hook.js"
   Fails: `../../src/relay/session-main.js` not found.
   GREEN — `relayHomeOf`, `buildSettings`, `DEFAULT_HOOK_PATH`, `main` covering argv, home, settings write only.
2. RED — rows over `deps.hookPath` holding `"`, `$`, a backtick, a backslash, a newline (escape), DEL (escape): "Given a hook path holding <word>, When the settings are written, Then it is refused and no settings file exists". Fails: `main` writes the settings with that path.
   GREEN — `hookPathProblem` in `main`.
3. RED — "Given a lane id missing from the lane table, When the settings are written, Then it is refused with exit 2 and no file" and "Given an unreadable lane table, When …, Then it is refused". Fails: `main` writes the file for any id.
   GREEN — the lane table lookup.
4. RED — "Given lane a whose socket file has no listener, When the settings are written, Then it is refused as having no live socket" (a second home whose lanes file lists a, with a plain file, not a listener, at sock/a.sock; `probeTimeoutMs: 200`). Fails: `main` writes the file.
   GREEN — the connect probe.
5. RED — "Given the relay-session bin and a live lane, When spawned, Then it prints the settings path and exits 0" (spawn `node engine/bin/relay-session.js a` with env `{ PATH, CRAFT_RELAY_HOME: home }`). Fails: the bin does not exist.
   GREEN — create `engine/bin/relay-session.js`. GUARD: engine/test/bin-entry-symlink.bin.test.js (refuses `/nonexistent`, exit 2).
6. REFACTOR — `main` split into `readLane`, `probeSocket`, `writeSettings`; each ≤ 20 lines.

### Gate
`cd engine && node --test 'test/relay/**/*.test.js' test/bin-entry-symlink.bin.test.js`, then once `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?` from the worktree root.

### Commit
`feat(relay): relay-session writes a relayed session's settings`

## Part 10 — relay.sh: start, stop, status, session

### Context
Creates:
- `scripts/relay.sh` — mode 100755 (`chmod 755`), bash, `set -euo pipefail`, `umask 077`. Header comment: one-line purpose and the four commands. Resolves `SCRIPTS_DIR`/`ENGINE_DIR` exactly as scripts/driver-state.sh does. `RELAY_HOME="${CRAFT_RELAY_HOME:-$HOME/.config/craft-relay}"`; derived: `LANES="$RELAY_HOME/lanes"`, `SOCK_DIR="$RELAY_HOME/sock"`, `STATE_DIR="$RELAY_HOME/state"`, `PID_FILE="$STATE_DIR/daemon.pid"`, `OUT_FILE="$STATE_DIR/daemon.out"`, `LOG_FILE="$STATE_DIR/relay.log"`. Must pass `shellcheck` (static-lints runs it on scripts/*.sh) and contain none of the stub-lint words.
  - `start [daemon flags…]`: a missing lanes file → `relay: no lane table at <path>` on stderr, exit 1, nothing launched; `mkdir -p` state and sock; a live recorded pid whose `ps -p "$pid" -o command=` names relay-daemon.js → `relay: already running (pid <n>)` on stderr, exit 1; remove `"$SOCK_DIR"/*.sock` left by a dead daemon; `nohup node "$ENGINE_DIR/bin/relay-daemon.js" --lanes "$LANES" --sock-dir "$SOCK_DIR" --state "$STATE_DIR" ${config} "$@" </dev/null >"$OUT_FILE" 2>&1 &` where `config` stands for a bash array `config_args` holding `--config "$RELAY_HOME/config.json"` only when that file exists, expanded with the bash 3.2 `set -u`-safe idiom `${config_args[@]+"${config_args[@]}"}` (never an unquoted string: shellcheck SC2086) (the daemon's default adapter is slack, R-750, so `start` alone means Slack); write `$!` to the pid file; lane ids = first field of each non-blank, non-`#` row of the lanes file (`awk`); poll every 0.1 s up to 100 times until every `"$SOCK_DIR/<id>.sock"` is a socket (`-S`) → `relay: started (pid <n>)`, exit 0; the pid dying first or the bound running out → print `relay: failed to start` plus `tail -n 20 "$OUT_FILE"` on stderr, kill the pid if still alive, remove the pid file, exit 1.
  - `stop`: no pid file → `relay: not running`, exit 0; pid dead, or alive with a command not naming relay-daemon.js → remove the pid file, `relay: removed a stale pid file`, exit 0, never signalling it; else `kill -TERM`, wait up to 5 s for it to die, remove the pid file, `relay: stopped`, exit 0.
  - `status`: running (same pid test) → `relay: running (pid <n>)` plus the last ` listening ` and the last ` heartbeat ` line of relay.log (each `{ grep … || true; } | tail -n 1`), exit 0; else `relay: not running`, exit 1.
  - `session <lane> [--] [claude args…]`: no lane → usage on stderr, exit 2; drop one leading `--`; `settings="$(CRAFT_RELAY_HOME="$RELAY_HOME" node "$ENGINE_DIR/bin/relay-session.js" "$lane")" || exit 2`; `exec claude --bg --setting-sources user --settings "$settings" "$@"`.
  - Anything else → usage on stderr, exit 2.
- `engine/test/relay/relay-sh.test.js` — new.
- `test/hooks.test.js` — one F8 row after the test "Given hooks/hooks.json, when parsed, then PreToolUse binds Bash to the quoted git-no-ext-diff command" (around line 737). This file is CommonJS; reuse its `readHooksConfig()` (line 668).

relay-sh.test.js harness: `RELAY_SH = fileURLToPath(new URL('../../../scripts/relay.sh', import.meta.url))`; `run(args, env)` = `spawnSync('bash', [RELAY_SH, ...args], { env, encoding: 'utf8', timeout: 20000 })`; env `{ PATH: <stub-bin>:<process.env.PATH>, HOME: root, CRAFT_RELAY_HOME: join(root, 'h') }` with `root = mkdtempSync('/tmp/r-')`; lanes `a craft task\nb craft t2\n`; daemon flags `['--adapter', 'canned', '--canned-delay-s', '1']`. Stub `claude` in `<root>/bin/claude` (mode 755): `#!/bin/bash` then `printf '%s\n' "$@" > "$CLAUDE_ARGV"` (the test sets `CLAUDE_ARGV`). `after`/`afterEach`: `run(['stop'])`, then if the pid file still names a live pid, `process.kill(pid, 'SIGKILL')` inside a try that rethrows anything but `ESRCH`; `rmSync(root, …)`. Lessons: docs/contributing/lessons/010-a-timeout-must-kill-the-process-group.md (no orphan daemon after a red run: check `ps -A -o pid,ppid,command | /usr/bin/grep relay-daemon` after a failing run).

Reference (read-only): scripts/driver-state.sh, engine/bin/relay-daemon.js, engine/bin/relay-session.js, hooks/hooks.json. Tool rule: `/usr/bin/…` binaries only; see Shared conventions.

### TDD steps
1. RED — "Given a lane table and the canned adapter, When relay.sh start runs, Then it exits 0 once both lane sockets exist and records a live pid". Fails: scripts/relay.sh does not exist (bash exits 127).
   GREEN — `scripts/relay.sh` with `start` (launch, pid file, socket wait) and the usage fallback.
2. RED — "Given a running relay, When relay.sh start runs again, Then it refuses with exit 1 and the first daemon keeps running"; "Given no lane table, When relay.sh start runs, Then it exits 1 naming the missing table and records no pid"; "Given a lane table the daemon refuses, When relay.sh start runs, Then it exits 1, prints the daemon refusal and leaves no pid file" (lanes `a p`, two fields). Fails: the second start overwrites the pid file and exits 0 / awk fails on the missing file under `set -e` with no message / cycle 1's start waits out the full bound and keeps the pid file.
   GREEN — the lanes-file check, the live-pid refusal and the failure path.
3. RED — "Given a running relay, When relay.sh stop runs, Then the daemon exits, its sockets are gone and the pid file is removed"; "Given a pid file naming a dead process, When relay.sh stop runs, Then it removes the file with a message and exits 0"; "Given a pid file naming a live process that is not the relay, When relay.sh stop runs, Then that process is not signalled and the pid file is removed" (a spawned `sleep 30`, killed in `finally`). Fails: `stop` is usage, exit 2.
   GREEN — `stop`.
4. RED — "Given a running relay, When relay.sh status runs, Then it exits 0 and prints the listening line" and "Given no relay, When relay.sh status runs, Then it exits 1 with not running". Fails: usage, exit 2.
   GREEN — `status`.
5. RED — "Given a running relay and a stub claude on PATH, When relay.sh session a runs with extra args, Then claude gets --bg, --setting-sources user, --settings and the extra args, and the settings file is mode 0600 and holds lane a's socket" (argv lines `['--bg', '--setting-sources', 'user', '--settings', <file>, '-p', 'hi']`; parse the file: `env.RELAY_SOCKET` = `<relay-home>/sock/a.sock`, one `AskUserQuestion` hook with `timeout` 86400); "Given a lane missing from the table, When relay.sh session runs, Then it exits 2 and claude is never run" (no `CLAUDE_ARGV` file). Fails: usage, exit 2.
   GREEN — `session`.
6. GUARD — in `test/hooks.test.js`: "Given hooks/hooks.json, when parsed, then no event binds an AskUserQuestion matcher" (flatten every event's bindings; assert none has `matcher` `AskUserQuestion`). Passes: hooks/hooks.json declares PreToolUse[Bash], SessionStart[compact], PreCompact only (R-744).
7. REFACTOR — one `is_relay_pid` function shared by start, stop, status; `shellcheck scripts/relay.sh` clean.

### Gate
`cd engine && node --test 'test/relay/**/*.test.js'`, `node --test test/hooks.test.js`, `shellcheck scripts/relay.sh`, then once `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?` from the worktree root.

### Commit
`feat(relay): relay.sh start, stop, status and session`

## Part 11 — Ask relay guide, relay spec, README row, CHANGELOG line

### Context
Docs-only part (no engine/src delta), plus the root test that replaces the spike's manifest check.

Creates or edits:
- `docs/guides/ask-relay.md` — new user guide. Sections: what it does (a background Claude Code session's `AskUserQuestion` reaches one person in Slack, the answer returns to the session; one sentence telling it apart from examples/decisions-remote, which polls Slack through an MCP server for the decisions phase only); Slack app setup with the manifest inline as a fenced `yaml` block — the spike manifest verbatim (`/usr/bin/git cat-file -p f81e21a:spike/autonomy/relay/adapters/slack.manifest.yml`): scopes `chat:write`, `channels:history`, `channels:read`, `channels:manage`, bot event `message.channels`, interactivity on, Socket Mode on, token rotation off; config and lanes (the relay home `<home>/.config/craft-relay`, override `CRAFT_RELAY_HOME`; config.json 0600 in a 0700 dir outside any git work tree (a dotfiles repository at `<home>` counts: the relay then refuses to start; set CRAFT_RELAY_HOME outside it), shape `{"appToken":"xapp-…","botToken":"xoxb-…","allowList":["<member-id>"],"projects":{"<project>":"<channel-id>"}}`; the `lanes` file rows `<lane-id> <project> <task…>`, `#` comments, fixed at start); scripts/relay.sh start, status, stop; launching a session with scripts/relay.sh session <lane> -- <claude args> and what the generated settings hold; enable craft at user scope inside a relayed session (`--setting-sources user`); a dry run with scripts/relay.sh start --adapter canned --canned-delay-s 5; the security model in plain words (design S1–S9: one verb on the socket, tokens only in the daemon, config refused when group/other-readable or inside a repository, no token from env, the hook prints nothing on failure, the timeout fallback is not relayed, only allow-listed members answer, no permission relay, nothing replayed after a restart, lane bound by socket, user settings only); the known-limits table from design §6 (13 rows) verbatim; the edge-behaviour table from design §5. Placeholders only: no token, member id, channel id or home path.
- `docs/contributing/specs/relay.md` — new living spec; line 1 `---`, then `subjects:` listing every relay file (shape: docs/contributing/specs/driver.md): engine/src/relay/{lanes,config,core,answer-mapping,relay,daemon-main,hook-main,session-main}.js, engine/src/relay/adapters/{canned,routing,slack,slack-wire,slack-channels}.js, engine/bin/relay-{daemon,hook,session}.js, scripts/relay.sh — each as its own `  - <path>` line. Body: the AskPort (`post`, `candidates`, `settle`, `notice`, `botId`, optional `start`/`stop`); the wire (request and reply lines, one request per connection, key scoping); the lifecycle constants (`EXPIRY_GRACE_S = 120`, `LATE_ANSWER_WINDOW_S = 900`, `HEARTBEAT_S = 60`, hook `timeout: 86400`); the relay-home layout table (design §4). This page is in the hygiene scan: none of the words stryker, mutation, mutant, github, gh. It is in the intention-lint corpus: every subject must exist.
- `README.md` — Docs table (around line 311): add `| [guides/ask-relay.md](docs/guides/ask-relay.md) | put a background session's questions to a person in Slack |` after the concepts row.
- `CHANGELOG.md` — under `## [Unreleased]` `### Added`, one line: an ask relay (scripts/relay.sh) that puts a background Claude Code session's `AskUserQuestion` calls to a person in Slack and returns the answer to the session; see `docs/guides/ask-relay.md`.
- `test/ask-relay-guide.test.js` — new, CommonJS like the rest of test/ (`'use strict'`, `require('node:test')`).

Policing: prose-lint (touched .md files) bans delve, leverage, seamless, robust, "it's important to note", "in conclusion"; docs-structure-lint bans file names with -P<n>-, SC5-, SPIKE.md under docs/guides; the home-path scan covers every tracked file; intention-lint (`node engine/bin/intention-lint.js $(bash scripts/living-corpus.sh)`) checks the spec's `subjects`. No README count changes (no counted corpus covers guides or specs). Lesson docs/contributing/lessons/005-readme-drift-counts-untracked-docs.md: create and commit these docs in this part only.

Reference (read-only): design doc sections 4–6; docs/contributing/specs/driver.md; examples/decisions-remote/ (do not edit). Tool rule: `/usr/bin/…` binaries only, spike via `/usr/bin/git cat-file -p`; see Shared conventions.

### TDD steps
1. RED — create `test/ask-relay-guide.test.js`:
   - "Given the ask relay guide, When its yaml fence is read, Then Socket Mode, interactivity and every scope the adapter needs are declared" (the spike's eight wanted lines: `socket_mode_enabled: true`, `is_enabled: true`, `token_rotation_enabled: false`, `- chat:write`, `- channels:history`, `- channels:read`, `- channels:manage`, `- message.channels`, matched against trimmed lines of the first ```` ```yaml ```` block)
   - "Given the ask relay guide, When read, Then it names CRAFT_RELAY_HOME, the canned dry run and --setting-sources user"
   Fails: docs/guides/ask-relay.md does not exist (ENOENT).
   GREEN — write `docs/guides/ask-relay.md`.
2. GREEN (no test of its own; ci.sh's intention-lint and readme-drift police it) — write `docs/contributing/specs/relay.md`, the README row, the CHANGELOG line.
3. REFACTOR — prose pass: short sentences, no ban-list word.

### Gate
`node --test test/ask-relay-guide.test.js`, `node engine/bin/intention-lint.js $(bash scripts/living-corpus.sh)`, then once `nice -n 19 bash scripts/ci.sh > <tmpfile> 2>&1; echo $?` from the worktree root.

### Commit
`docs(relay): ask relay guide and relay spec`
