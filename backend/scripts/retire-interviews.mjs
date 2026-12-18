import "dotenv/config";
import mongoose from "mongoose";
import { createInterface } from "node:readline/promises";

async function main() {
  const args = process.argv.slice(2);
  const mode = args[0] ?? "--dry-run";
  if (args.length > 1 || !["--dry-run", "--drop"].includes(mode))
    throw new Error("Use --dry-run or --drop.");
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is required.");
  const client = new mongoose.mongo.MongoClient(uri);
  try {
    await client.connect();
    const db = client.db();
    const name = "interviews";
    const target = db.databaseName + "." + name;
    console.log("Target:", target);
    const [info] = await db.listCollections({ name }).toArray();
    if (!info) {
      console.log("0 records. Collection does not exist.");
      return;
    }
    if (info.type !== "collection") throw new Error("Unexpected collection type.");
    const records = db.collection(name);
    const owners = records.aggregate([
      { $group: { _id: "$userId", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]);
    let total = 0;
    for await (const owner of owners) {
      console.log("User ID:", String(owner._id ?? "unassigned"), "records:", owner.count);
      total += owner.count;
    }
    console.log("Total records:", total);
    if (mode === "--dry-run") {
      console.log("Dry run. No changes made.");
      return;
    }
    if (!process.stdin.isTTY) throw new Error("Interactive confirmation required.");
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const confirmation = "DROP " + target;
    try {
      const answer = await prompt.question(
        "Back up the database first. To permanently delete this collection type " + confirmation + ": ",
      );
      if (answer !== confirmation) throw new Error("Cancelled. No changes made.");
    } finally {
      prompt.close();
    }
    if ((await records.countDocuments()) !== total)
      throw new Error("Record count changed. Review a fresh dry run.");
    await records.drop();
    console.log("Dropped", target);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
