import { MongoMemoryServer } from "mongodb-memory-server-core";
process.env.SHIFT_DEMO = "1";
const { start } = await import("./start.js");
const db = await MongoMemoryServer.create({
  instance: { launchTimeout: 60000 },
  binary: { version: "7.0.14" },
});
const examples = [
  [
    "Investigate checkout timeouts",
    "Check the gateway latency chart before the next traffic peak. Attach the request IDs to INC-142.",
    "Urgent",
    "Open",
    "",
  ],
  [
    "Verify overnight backup",
    "Compare the row counts against yesterday’s snapshot before closing the maintenance window.",
    "Normal",
    "Claimed",
    "Mira",
  ],
  [
    "Rotate staging certificate",
    "The new bundle is ready. Verify the certificate chain from outside the network.",
    "Normal",
    "Open",
    "",
  ],
  [
    "Clear the import queue",
    "All pending customer imports have been replayed.",
    "Normal",
    "Resolved",
    "Dev",
  ],
];
await start(
  db.getUri("demo"),
  examples.map(([title, details, priority, stage, owner], i) => ({
    title,
    details,
    priority,
    stage,
    owner,
    version: 0,
    updatedAt: new Date(Date.now() - i * 900000),
  })),
);
