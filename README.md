# ShiftRelay

[![Verify handoffs](https://github.com/AbeerChaturvedi/ShiftRelay/actions/workflows/check.yml/badge.svg)](https://github.com/AbeerChaturvedi/ShiftRelay/actions)

At the end of a support shift, a message like “check the import queue” can get buried in chat. ShiftRelay keeps the next action, priority and current owner together. Two operators can open the same handoff, but only one can claim it.

![Seeded operations board with open, claimed and resolved handoffs](docs/board.png)

## Try it locally

Use Node.js 24 with npm. From a fresh checkout run

```sh
git clone https://github.com/AbeerChaturvedi/ShiftRelay.git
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

Run `npm test` for six integration tests against a temporary MongoDB process. Run `node test/browser.mjs` with the demo running and Chrome installed. This writes a screenshot and changes the demo data. Use a fresh demo for repeatable results.

The [first browser run](https://github.com/AbeerChaturvedi/ShiftRelay/actions/runs/50721964258) stopped before the claim step. A doubled backslash in the JSX input patterns rejected ordinary text. [The fix](https://github.com/AbeerChaturvedi/ShiftRelay/commit/6534bee) corrected both inputs. The [rerun](https://github.com/AbeerChaturvedi/ShiftRelay/actions/runs/50722610698) passed the build, six API tests and a 375px Chrome workflow through creation, claim, search, resolution, reopening and reload.

## Code0 development experience

Code0 2.3.5 ran in VS Code 1.150.0. The following checks describe the limits of the signed-out session. No chat response or indexed analysis was available.

| Development question | Code0 activity | Independent check and outcome |
|---|---|---|
| Is the checkout available for analysis? | Refreshed Files and tried Add a repository. The message explained the team graph requires sign-in. | Checked origin and the published branch separately. Opening the checkout alone did not populate Files. |
| Which change touched title validation? | Invoked Toggle Inline Blame on main.jsx and checked adjacent lines. No attribution was visible. | Ran git blame -L 242,243 src/main.jsx. The label came from 83b0c66 and the pattern from 6534bee. The browser rerun confirmed the fix. |
| How does a claim reach storage? | Open Repository Graph returned the Frigga login screen. | Traced submit → sync → request → PATCH → findOneAndUpdate manually. The concurrent test verifies one success and one conflict. |

## Boundaries

Designed for a trusted local demo. Names are self-reported, and any visitor with access can change a handoff. The server binds to loopback. Use synthetic data. A shared deployment would need identity, authorization, pagination and an audit trail. Updates from other tabs require Refresh.

