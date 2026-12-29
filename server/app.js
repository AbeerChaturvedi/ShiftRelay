import { access } from "./access.js";
import express from "express";
import { ObjectId } from "mongodb";

const stages = ["Open", "Claimed", "Resolved"];
export async function prepare(items) {
  await items.createIndex({ updatedAt: -1, _id: -1 });
  await items.createIndex({ stage: 1, updatedAt: -1, _id: -1 });
  await items.createIndex({ requestKey: 1 }, { unique: true, sparse: true });
}

export function createApp(items, options) {
  const app = express();
  app.use("/api", access(options));
  app.use(express.json({ limit: "8kb" }));
  app.get("/api/items", async (req, res) => {
    const { stage, limit = "100", offset = "0" } = req.query;
    const natural = (v) => typeof v === "string" && /^[0-9]{1,6}$/.test(v);
    if (
      (stage !== undefined && !stages.includes(stage)) ||
      !natural(limit) ||
      +limit < 1 ||
      +limit > 100 ||
      !natural(offset)
    )
      return res.status(400).json({ error: "Invalid stage, limit or offset." });
    const rows = await items
      .find(stage ? { stage } : {}, { projection: { requestKey: 0 } })
      .sort({ updatedAt: -1, _id: -1 })
      .skip(+offset)
      .limit(+limit + 1)
      .toArray();
    res
      .set("X-Has-More", String(rows.length > +limit))
      .json(rows.slice(0, +limit));
  });
  app.post("/api/items", async (req, res) => {
    const { title, details = "", priority } = req.body ?? {};
    if (
      typeof title !== "string" ||
      !title.trim() ||
      title.trim().length > 90 ||
      typeof details !== "string" ||
      details.length > 600 ||
      !["Normal", "Urgent"].includes(priority)
    )
      return res.status(400).json({
        error:
          "Provide a title (1–90 characters), valid priority and up to 600 characters of context.",
      });
    const item = {
      title: title.trim(),
      details: details.trim(),
      priority,
      stage: "Open",
      owner: "",
      version: 0,
      updatedAt: new Date(),
    };
    const key = req.get("Idempotency-Key");
    if (key !== undefined && !/^[A-Za-z0-9_-]{8,100}$/.test(key))
      return res.status(400).json({ error: "Invalid idempotency key." });
    if (key) item.requestKey = (req.actor?.name ?? "local demo") + ":" + key;
    item.history = [
      {
        stage: item.stage,
        actor: req.actor?.name ?? null,
        at: item.updatedAt,
        version: 0,
      },
    ];
    try {
      await items.insertOne(item);
      delete item.requestKey;
      return res.status(201).json(item);
    } catch (error) {
      if (!key || error.code !== 11000) throw error;
      const old = await items.findOne(
        { requestKey: item.requestKey },
        { projection: { requestKey: 0 } },
      );
      if (!old) throw error;
      if (["title", "details", "priority"].some((k) => old[k] !== item[k]))
        return res
          .status(409)
          .json({ error: "Key already used for a different handoff." });
      return res.status(200).json(old);
    }
  });
  app.patch("/api/items/:id", async (req, res) => {
    const { version, owner = "", stage } = req.body ?? {};
    if (
      !ObjectId.isValid(req.params.id) ||
      !Number.isSafeInteger(version) ||
      version < 0 ||
      !stages.includes(stage) ||
      typeof owner !== "string" ||
      (stage === "Claimed" && (!owner.trim() || owner.trim().length > 32))
    )
      return res.status(400).json({
        error: "Check the handoff, action and owner (1–32 characters).",
      });
    const _id = new ObjectId(req.params.id);
    if (
      req.actor &&
      ((stage === "Claimed" && owner.trim() !== req.actor.name) ||
        (stage === "Open" && req.actor.role !== "lead"))
    )
      return res
        .status(403)
        .json({ error: "Action not permitted for this account." });
    const previous = stages[(stages.indexOf(stage) + 2) % 3];
    const changes = { stage, updatedAt: new Date() };
    if (stage !== "Resolved")
      changes.owner = stage === "Open" ? "" : owner.trim();
    const result = await items.findOneAndUpdate(
      {
        _id,
        version,
        stage: previous,
        ...(req.actor?.role === "operator" && stage === "Resolved"
          ? { owner: req.actor.name }
          : {}),
      },
      {
        $set: changes,
        $inc: { version: 1 },
        $push: {
          history: {
            $each: [
              {
                stage,
                version: version + 1,
                actor: req.actor?.name ?? null,
                at: changes.updatedAt,
              },
            ],
            $slice: -50,
          },
        },
      },
      { returnDocument: "after", projection: { requestKey: 0 } },
    );
    if (result) return res.json(result);
    if (!(await items.findOne({ _id })))
      return res.status(404).json({ error: "Handoff not found." });
    res.status(409).json({
      error:
        "The handoff changed or the action is unavailable. Refresh and try again.",
    });
  });
  app.use("/api", (req, res) =>
    res.status(404).json({ error: "Unknown endpoint." }),
  );
  app.use(express.static("dist"));
  app.use((err, req, res, next) => {
    const status = [400, 413].includes(err.status) ? err.status : 500;
    res.status(status).json({
      error:
        status === 500
          ? "Storage unavailable. Try again."
          : "Invalid or oversized request.",
    });
  });
  return app;
}
