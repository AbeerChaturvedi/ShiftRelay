import { parseAccounts } from "./access.js";
import { MongoClient } from "mongodb";
import { createApp, prepare } from "./app.js";
export async function start(uri, seed = []) {
  const accounts = parseAccounts(process.env.SHIFT_ACCOUNTS);
  const client = await MongoClient.connect(uri, {
    serverSelectionTimeoutMS: 5000,
  });
  const items = client.db().collection("handoffs");
  await prepare(items);
  if (seed.length) await items.insertMany(seed);
  const port = Number(process.env.PORT || 3000);
  createApp(items, {
    accounts,
    log: (event) => console.log(JSON.stringify(event)),
  }).listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
}
if (!process.env.SHIFT_DEMO)
  await start(
    process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/shiftrelay",
  );
