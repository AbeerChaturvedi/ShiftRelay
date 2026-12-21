import express from "express";
import { ObjectId } from "mongodb";

const stages = ["Open", "Claimed", "Resolved"];
export function createApp(items) {
  const app = express();
  app.use(express.json({ limit: "8kb" }));
  app.get("/api/items", async (req, res) => {
    res.json(await items.find().sort({ updatedAt: -1, _id: -1 }).toArray());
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
      return res
        .status(400)
        .json({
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
    await items.insertOne(item);
    res.status(201).json(item);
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
      return res
        .status(400)
        .json({
          error: "Check the handoff, action and owner (1–32 characters).",
        });
    const _id = new ObjectId(req.params.id);
    const previous = stages[(stages.indexOf(stage) + 2) % 3];
    const changes = { stage, updatedAt: new Date() };
    if (stage !== "Resolved")
      changes.owner = stage === "Open" ? "" : owner.trim();
    const result = await items.findOneAndUpdate(
      { _id, version, stage: previous },
      { $set: changes, $inc: { version: 1 } },
      { returnDocument: "after" },
    );
    if (result) return res.json(result);
    if (!(await items.findOne({ _id })))
      return res.status(404).json({ error: "Handoff not found." });
    res
      .status(409)
      .json({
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
    res
      .status(status)
      .json({
        error:
          status === 500
            ? "Storage unavailable. Try again."
            : "Invalid or oversized request.",
      });
  });
  return app;
}
