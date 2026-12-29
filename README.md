# ShiftRelay

[![Verify handoffs](https://github.com/AbeerChaturvedi/ShiftRelay/actions/workflows/check.yml/badge.svg)](https://github.com/AbeerChaturvedi/ShiftRelay/actions)

At the end of a support shift, a message like “check the import queue” can get buried in chat. ShiftRelay keeps the next action, priority and current owner together. Two operators can open the same handoff, but only one can claim it.

![Seeded operations board with open, claimed and resolved handoffs](docs/board.png)

## Try it locally

Use Node.js 24 with npm. From a fresh checkout run

```sh
git clone --branch test/handoff-contention https://github.com/AbeerChaturvedi/ShiftRelay.git
cd ShiftRelay
npm ci
npm run demo
```

Open http://127.0.0.1:3000. The demo downloads a real MongoDB 7.0.14 binary on first use, starts a temporary database and seeds four examples. Allow time and disk space for the download. Stop with Ctrl+C. Demo changes disappear on shutdown.

1. Create an urgent handoff for “Check queue latency” with a short investigation note.
2. Open a second tab. Claim the card in the first tab, then try to claim the stale copy in the second. Close the dialog and refresh to see the winning owner.
3. Search by owner, resolve the item and check Resolved. Reopening clears the owner for the next shift. Search and status reset after a successful write.

For durable data, start MongoDB locally and run `npm run build` then `npm start`. Set `MONGODB_URI` in the process environment to override `mongodb://127.0.0.1:27017/shiftrelay`. Include the database name. Set `PORT` to change the listening port. Keep credentials outside Git.

## From click to storage

React renders the board and filters the loaded rows in [main.jsx](src/main.jsx). Vite builds the client into dist. [Node](server/start.js) connects the MongoDB driver and injects the handoffs collection into [Express](server/app.js), which serves both the client and JSON endpoints on the same origin.

| Request | Payload | Result |
|---|---|---|
| GET /api/items | None | Latest updates first |
| POST /api/items | title, priority (Normal or Urgent), optional details | 201, server assigns Open and version 0 |
| PATCH /api/items/:id | version, next stage, owner when claiming | 200, updated document |

The only cycle is Open → Claimed → Resolved → Open. A single findOneAndUpdate checks the id, previous stage and version before incrementing the version. Checking the version prevents an old tab from claiming a card that went through an entire cycle and returned to Open. Invalid input returns 400, unknown ids 404, conflicts 409 and oversized requests 413. Storage errors use a generic message.

## Verification

Run `npm test` for twelve integration tests against a temporary MongoDB process. Run `node test/browser.mjs` with the demo running and Chrome installed. This writes a screenshot and changes the demo data. Use a fresh demo for repeatable results.

The [first browser run](https://github.com/AbeerChaturvedi/ShiftRelay/actions/runs/50721964258) stopped before the claim step. A doubled backslash in the JSX input patterns rejected ordinary text. [The fix](https://github.com/AbeerChaturvedi/ShiftRelay/commit/6534bee) corrected both inputs. The [rerun](https://github.com/AbeerChaturvedi/ShiftRelay/actions/runs/50722610698) passed the build, six API tests and a 375px Chrome workflow through creation, claim, search, resolution, reopening and reload.

## Code0 development experience

Used Code0 2.3.5 with the public ShiftRelay checkout. The signed-in graph, Functions and Git Tree views supported these checks. Chat providers stopped before generating answers.

| Activity | What Code0 showed | Independent verification and result |
|---|---|---|
| Trace server startup | Graph → Files separated demo.js, start.js and app.js. Selecting start.js showed one incoming and one outgoing edge. | Checked the dynamic import in demo.js and the createApp import in start.js. Confirmed the temporary database is isolated from ordinary startup. |
| Review database integration | The mongodb package inspector identified app.js and start.js as consumers. | Checked ObjectId validation separately from MongoClient.connect. Integration tests verify missing and malformed IDs. |
| Audit the claim workflow | Functions grouped three routes under server and identified app.js as the entry. | Reviewed the PATCH filter and added a test that replays a stale claim after reopening. Version 0 is rejected even when the stage is Open again. Version 3 succeeds. |
| Prevent validation regressions | Git Tree → Diff and Blame traced both input changes at lines 236 and 243 to 6534bee. | Compared git blame with the browser failure. Added Chrome assertions for blank and valid owner and title fields. Both inputs passed. |

The expanded suite in c1c316f passed seven local integration tests and the mobile browser run.

## Boundaries

The default board binds to loopback and trusts self-reported names. Use synthetic data. Optional account mode enforces roles, but a shared deployment still needs managed identities, encrypted transport and durable audit retention. Refresh to see updates from other tabs. Offset pagination bounds each response. The browser still loads the whole board for search.



### Reproduce a contested handoff

Run `npm ci`, then `npm test` with Node 24. The integration suite uses an ephemeral MongoDB 7.0.14 process and may download its binary on first use. The final test creates a fresh item in each of three rounds. It starts 100 PATCH requests without waiting for earlier responses, each using version zero and a distinct owner.

The test requires one 200 response and 99 conflicts per round. It reads the document directly from MongoDB to verify that the winning owner, Claimed stage and version one persisted. A timeout, unexpected status or inconsistent document fails the test. Each JSON line records the 95th completion time from the common batch start, including local dispatch and response parsing. This tests correctness under contention on one document. It cannot establish production capacity.

The compare-and-set predicate includes ID, previous stage and version. Reopening increases the version, so an old claim cannot become valid again. The default loopback demo trusts caller names. Use the optional account mode below for local role checks.

[Hosted race evidence](https://github.com/AbeerChaturvedi/ShiftRelay/actions/runs/52329638904) on Linux x64, Node 24.24.0 and MongoDB 7.0.14 recorded a single winner, 99 conflicts and the correct version-one owner in all three rounds. The 95th completion from each batch start took 182, 122 and 115 ms respectively.

### Retry and access contract

POST accepts an optional Idempotency-Key of 8–100 letters, numbers, underscores or hyphens. A unique sparse index scopes the key to the signed-in account or the shared demo. A replay returns the current document with 200. Different normalized fields for that key return 409. The board retains a key for retries while the same creation dialog stays open. A changed payload starts a new intent.

GET accepts stage, limit (1–100, default 100) and nonnegative offset up to 999999. X-Has-More signals another page. Offset pages may shift during writes. Reload for a fresh view. The latest 50 state events are stored in the same document and updated atomically. This bounded history is not an immutable audit service. Each process logs method, route template, duration and status and admits 600 requests per minute across the local board.

Set SHIFT_ACCOUNTS to a JSON object keyed by account name with role and secret fields. For a disposable operator in PowerShell, generate a new value locally and keep it private.

```powershell
$env:SHIFT_ACCOUNTS = @{Mira=@{role='operator';secret=[guid]::NewGuid().ToString()}} | ConvertTo-Json -Compress
npm run demo
```

Use a private browser window for HTTP Basic authentication. Claims must use the account name. A viewer can read, an operator can also create, claim and resolve their own items, and a lead can additionally resolve any claim or reopen. A mismatched owner during resolution returns 409. Invalid configuration stops startup. When unset the original local demonstration remains available without authentication. Keep the service on loopback. Basic credentials need encrypted transport outside local development. Never commit account values.
