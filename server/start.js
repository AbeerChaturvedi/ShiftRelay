import { MongoClient } from "mongodb";
import { createApp } from "./app.js";
export async function start(uri, seed = []) {
  const client = await MongoClient.connect(uri, {
    serverSelectionTimeoutMS: 5000,
  });
  const items = client.db().collection("handoffs");
  if (seed.length) await items.insertMany(seed);
  const port = Number(process.env.PORT || 3000);
  createApp(items).listen(port, "127.0.0.1", () =>
    console.log("http://127.0.0.1:" + port),
  );
}
if (!process.env.SHIFT_DEMO)
  await start(
    process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/shiftrelay",
  );
