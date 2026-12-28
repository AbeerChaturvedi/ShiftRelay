import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { MongoClient, ObjectId } from "mongodb";
import { createApp } from "../server/app.js";
let db, client, server, items, url;
before(async () => {
  db = await MongoMemoryServer.create({
    instance: { launchTimeout: 60000 },
    binary: { version: "7.0.14" },
  });
  client = await MongoClient.connect(db.getUri());
  items = client.db().collection("handoffs");
  server = createApp(items).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  url = "http://127.0.0.1:" + server.address().port + "/api/items";
});
after(async () => {
  server?.close();
  await client?.close();
  await db?.stop();
});
async function send(data, status, id = "") {
  const r = await fetch(url + (id ? "/" + id : ""), {
    method: id ? "PATCH" : "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  assert.equal(r.status, status);
  const result = await r.json();
  if (status >= 400) assert.ok(result.error);
  return result;
}
const create = () =>
  send(
    {
      title: "  Check queue ",
      priority: "Urgent",
      owner: "unexpected",
      stage: "Resolved",
    },
    201,
  );
test("creation trims input and ignores client-managed fields", async () => {
  const item = await create();
  assert.equal(item.title, "Check queue");
  assert.equal(item.stage, "Open");
  assert.equal(item.owner, "");
  assert.deepEqual((await (await fetch(url)).json())[0], item);
});
test("invalid fields never reach storage", async () => {
  const count = await items.countDocuments();
  for (const data of [
    { title: " " },
    { title: "a".repeat(91) },
    { priority: "Low" },
    { details: "x".repeat(601) },
    { title: {} },
  ])
    await send({ title: "test", priority: "Normal", ...data }, 400);
  assert.equal(await items.countDocuments(), count);
});
test("claim, resolve and reopen persist ownership rules", async () => {
  const { _id } = await create();
  await send({ stage: "Resolved", version: 0 }, 409, _id);
  await send({ stage: "Claimed", version: 0, owner: " " }, 400, _id);
  await send({ stage: "Claimed", version: 0, owner: " Mina " }, 200, _id);
  assert.equal(
    (await send({ stage: "Resolved", version: 1 }, 200, _id)).owner,
    "Mina",
  );
  await send({ stage: "Open", version: 2 }, 200, _id);
  const saved = await items.findOne({ _id: new ObjectId(_id) });
  assert.equal(saved.version, 3);
  assert.equal(saved.owner, "");
  assert.equal(saved.stage, "Open");
});
test("only one concurrent claim wins and old versions stay invalid", async () => {
  const { _id } = await create();
  const responses = await Promise.all(
    ["Sam", "Jo"].map((owner) =>
      fetch(url + "/" + _id, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ owner, stage: "Claimed", version: 0 }),
      }),
    ),
  );
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  await send({ stage: "Resolved", version: 0 }, 409, _id);
});
test("missing and invalid IDs are distinct", async () => {
  const data = { stage: "Open", version: 1 };
  await send(data, 400, "bad");
  await send(data, 404, new ObjectId().toString());
});
test("invalid JSON and oversized payloads return JSON errors", async () => {
  for (const [body, status] of [
    ["{", 400],
    [JSON.stringify({ details: "x".repeat(9000) }), 413],
  ]) {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
    assert.equal(r.status, status);
    assert.ok((await r.json()).error);
  }
});

test("an old tab cannot claim a reopened handoff with the original version", async () => {
  const { _id } = await create();
  const claim = { stage: "Claimed", owner: "Lee", version: 0 };
  await send(claim, 200, _id);
  await send({ stage: "Resolved", version: 1 }, 200, _id);
  await send({ stage: "Open", version: 2 }, 200, _id);
  await send(claim, 409, _id);
  const saved = await items.findOne({ _id: new ObjectId(_id) });
  assert.equal(saved.version, 3);
  assert.equal(saved.owner, "");
  const fresh = await send({ ...claim, version: saved.version }, 200, _id);
  assert.equal(fresh.owner, "Lee");
  assert.equal(fresh.version, 4);
});

test("100 claimants race for one version in three independent rounds", {
  timeout: 120000,
}, async () => {
  for (let round = 1; round <= 3; round++) {
    const item = await create();
    const started = performance.now();
    const attempts = await Promise.all(
      Array.from({ length: 100 }, async (_, i) => {
        const owner = "worker-" + i;
        const response = await fetch(url + "/" + item._id, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ version: 0, stage: "Claimed", owner }),
          signal: AbortSignal.timeout(30000),
        });
        const body = await response.json();
        return { owner, body, status: response.status, ms: performance.now() - started };
      }),
    );
    const wins = attempts.filter((a) => a.status === 200);
    const conflicts = attempts.filter((a) => a.status === 409);
    assert.equal(wins.length, 1);
    assert.equal(conflicts.length, 99);
    assert.equal(wins[0].body.owner, wins[0].owner);
    const saved = await items.findOne({ _id: new ObjectId(item._id) });
    assert.equal(saved.owner, wins[0].owner);
    assert.equal(saved.version, 1);
    assert.equal(saved.stage, "Claimed");
    const times = attempts.map((a) => a.ms).sort((a, b) => a - b);
    console.log(JSON.stringify({
      round, wins: wins.length, conflicts: conflicts.length,
      p95BatchMs: Math.round(times[94]), storedVersion: saved.version,
      node: process.version, platform: process.platform, arch: process.arch,
    }));
  }
});
