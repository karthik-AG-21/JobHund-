import mongoose from "mongoose";
import { connectDatabase } from "../config/db.js";
import { Job } from "../models/Job.js";
import { classifyItJob, type ITCategory } from "../services/itJobClassifier.js";
import {
  buildJobDedupeKey,
  inferExperienceLevel,
  normalizeApplyUrl,
} from "../services/jobDeduplication.js";

interface RawJobDoc {
  _id: mongoose.Types.ObjectId;
  title: string;
  company?: string | null;
  location?: string | null;
  employmentType?: string | null;
  experienceLevel?: string | null;
  category?: string | null;
  sourceCategory?: string | null;
  skills?: string[];
  source: string;
  externalId: string;
  applyUrl: string;
  isActive?: boolean;
  publishedAt?: Date | null;
  fetchedAt?: Date | null;
  createdAt?: Date | null;
}

interface JobReferenceInfo {
  collectionName: string;
  field: string;
  isArray: boolean;
}

const KNOWN_REF_FIELDS = ["jobId", "job", "savedJobs", "appliedJobs"];

/**
 * Finds collections in MongoDB that reference Job ObjectIds (saved/applied/tracker).
 */
async function findReferencedJobIds(): Promise<{
  referencedIds: Set<string>;
  refLocations: JobReferenceInfo[];
}> {
  const db = mongoose.connection.db!;
  const collections = await db.listCollections().toArray();
  const referencedIds = new Set<string>();
  const refLocations: JobReferenceInfo[] = [];

  for (const colInfo of collections) {
    if (
      colInfo.name === "jobs" ||
      colInfo.name === "synclogs" ||
      colInfo.name === "synclocks" ||
      colInfo.name === "providerstates" ||
      colInfo.name === "pushsubscriptions" ||
      colInfo.name === "authtokens"
    ) {
      continue;
    }

    const col = db.collection(colInfo.name);
    for (const field of KNOWN_REF_FIELDS) {
      const sample = await col.findOne({ [field]: { $exists: true, $ne: null } });
      if (!sample) continue;

      const val = sample[field];
      const isArray = Array.isArray(val);
      refLocations.push({ collectionName: colInfo.name, field, isArray });

      const cursor = col.find(
        { [field]: { $exists: true, $ne: null } },
        { projection: { [field]: 1 } }
      );
      for await (const doc of cursor) {
        const fieldVal = doc[field];
        if (Array.isArray(fieldVal)) {
          for (const item of fieldVal) {
            if (item instanceof mongoose.Types.ObjectId) {
              referencedIds.add(item.toString());
            } else if (typeof item === "string" && mongoose.isValidObjectId(item)) {
              referencedIds.add(item);
            } else if (item && typeof item === "object" && "jobId" in item) {
              const nested = (item as { jobId?: unknown }).jobId;
              if (nested) referencedIds.add(String(nested));
            }
          }
        } else if (fieldVal) {
          referencedIds.add(String(fieldVal));
        }
      }
    }
  }

  return { referencedIds, refLocations };
}

async function remapReferencedJobIds(
  remap: Map<string, mongoose.Types.ObjectId>,
  refLocations: JobReferenceInfo[]
): Promise<number> {
  if (remap.size === 0 || refLocations.length === 0) return 0;
  const db = mongoose.connection.db!;
  let updatedRefs = 0;

  for (const loc of refLocations) {
    const col = db.collection(loc.collectionName);
    for (const [oldIdStr, canonicalId] of remap.entries()) {
      const oldObjectId = new mongoose.Types.ObjectId(oldIdStr);
      if (!loc.isArray) {
        const res = await col.updateMany(
          { [loc.field]: oldObjectId },
          { $set: { [loc.field]: canonicalId } }
        );
        const resStr = await col.updateMany(
          { [loc.field]: oldIdStr },
          { $set: { [loc.field]: canonicalId.toString() } }
        );
        updatedRefs += (res.modifiedCount ?? 0) + (resStr.modifiedCount ?? 0);
      } else {
        const res = await col.updateMany(
          { [loc.field]: oldObjectId },
          { $set: { [`${loc.field}.$[elem]`]: canonicalId } },
          { arrayFilters: [{ elem: oldObjectId }] }
        );
        updatedRefs += res.modifiedCount ?? 0;
      }
    }
  }

  return updatedRefs;
}

class UnionFind {
  private parent: number[];
  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
  }
  find(x: number): number {
    while (this.parent[x] !== x) {
      this.parent[x] = this.parent[this.parent[x]];
      x = this.parent[x];
    }
    return x;
  }
  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent[rb] = ra;
  }
}

async function run(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const applyMode = args.has("--apply");
  const dryRun = !applyMode;

  console.log(
    `\n=== JobHund Cleanup & Deduplication (${dryRun ? "DRY RUN" : "APPLY MODE"}) ===`
  );

  await connectDatabase();

  const { referencedIds, refLocations } = await findReferencedJobIds();
  console.log(
    `Checked external job references: ${refLocations.length} collection fields, ${referencedIds.size} referenced job IDs.`
  );

  const allJobs = await Job.find({})
    .select(
      "_id title company location employmentType experienceLevel category sourceCategory skills source externalId applyUrl isActive publishedAt fetchedAt createdAt"
    )
    .lean<RawJobDoc[]>();

  console.log(`Total jobs currently in database: ${allJobs.length}`);

  interface CandidateItJob {
    doc: RawJobDoc;
    itCategory: ITCategory;
    sourceCategory?: string;
    experienceLevel?: string;
    dedupeKey: string;
    normalizedApplyUrl: string;
  }

  const nonItDeletions: Array<{ doc: RawJobDoc; reason: string; isReferenced: boolean }> = [];
  const itCandidates: CandidateItJob[] = [];

  for (const doc of allJobs) {
    const sourceCat = doc.sourceCategory ?? doc.category ?? undefined;
    const result = classifyItJob({
      title: doc.title,
      sourceCategory: sourceCat,
      skills: doc.skills ?? [],
    });

    if (!result.accepted || !result.category) {
      nonItDeletions.push({
        doc,
        reason: result.reason,
        isReferenced: referencedIds.has(doc._id.toString()),
      });
      continue;
    }

    itCandidates.push({
      doc,
      itCategory: result.category,
      sourceCategory: sourceCat,
      experienceLevel:
        doc.experienceLevel ??
        inferExperienceLevel([doc.title, doc.employmentType ?? undefined]),
      dedupeKey: buildJobDedupeKey({
        title: doc.title,
        company: doc.company,
        location: doc.location,
      }),
      normalizedApplyUrl: normalizeApplyUrl(doc.applyUrl),
    });
  }

  // Group duplicate IT candidates using Union-Find across:
  // 1) source + externalId, 2) dedupeKey, 3) normalizedApplyUrl
  const uf = new UnionFind(itCandidates.length);
  const firstByExternal = new Map<string, number>();
  const firstByDedupeKey = new Map<string, number>();
  const firstByApplyUrl = new Map<string, number>();

  for (let i = 0; i < itCandidates.length; i += 1) {
    const c = itCandidates[i];
    const extKey = `${c.doc.source}::${c.doc.externalId}`;

    if (firstByExternal.has(extKey)) {
      uf.union(firstByExternal.get(extKey)!, i);
    } else {
      firstByExternal.set(extKey, i);
    }

    if (firstByDedupeKey.has(c.dedupeKey)) {
      uf.union(firstByDedupeKey.get(c.dedupeKey)!, i);
    } else {
      firstByDedupeKey.set(c.dedupeKey, i);
    }

    if (c.normalizedApplyUrl) {
      if (firstByApplyUrl.has(c.normalizedApplyUrl)) {
        uf.union(firstByApplyUrl.get(c.normalizedApplyUrl)!, i);
      } else {
        firstByApplyUrl.set(c.normalizedApplyUrl, i);
      }
    }
  }

  const groups = new Map<number, CandidateItJob[]>();
  for (let i = 0; i < itCandidates.length; i += 1) {
    const root = uf.find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root)!.push(itCandidates[i]);
  }

  const keptItJobs: CandidateItJob[] = [];
  const duplicateDeletions: Array<{
    duplicate: CandidateItJob;
    kept: CandidateItJob;
    matchReason: string;
  }> = [];
  const remap = new Map<string, mongoose.Types.ObjectId>();

  for (const group of groups.values()) {
    // Pick canonical job: prefer referenced saved/applied job, then active, then earliest created
    group.sort((a, b) => {
      const aRef = referencedIds.has(a.doc._id.toString()) ? 1 : 0;
      const bRef = referencedIds.has(b.doc._id.toString()) ? 1 : 0;
      if (aRef !== bRef) return bRef - aRef;

      const aActive = a.doc.isActive ? 1 : 0;
      const bActive = b.doc.isActive ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;

      const aTime = a.doc.createdAt ? new Date(a.doc.createdAt).getTime() : 0;
      const bTime = b.doc.createdAt ? new Date(b.doc.createdAt).getTime() : 0;
      return aTime - bTime;
    });

    const canonical = group[0];
    keptItJobs.push(canonical);

    for (let i = 1; i < group.length; i += 1) {
      const dup = group[i];
      const reasons: string[] = [];
      if (`${dup.doc.source}::${dup.doc.externalId}` === `${canonical.doc.source}::${canonical.doc.externalId}`) {
        reasons.push("source+externalId");
      }
      if (dup.dedupeKey === canonical.dedupeKey) {
        reasons.push("dedupeKey");
      }
      if (dup.normalizedApplyUrl === canonical.normalizedApplyUrl) {
        reasons.push("applyUrl");
      }

      duplicateDeletions.push({
        duplicate: dup,
        kept: canonical,
        matchReason: reasons.join("+") || "transitive",
      });

      if (referencedIds.has(dup.doc._id.toString())) {
        remap.set(dup.doc._id.toString(), canonical.doc._id);
      }
    }
  }

  // Category distribution of remaining IT jobs
  const categoryCounts = new Map<string, number>();
  for (const job of keptItJobs) {
    categoryCounts.set(job.itCategory, (categoryCounts.get(job.itCategory) ?? 0) + 1);
  }

  console.log("\n--- Summary ---");
  console.log(`Scanned total:         ${allJobs.length}`);
  console.log(`Non-IT to delete:      ${nonItDeletions.length}`);
  console.log(`Duplicates to delete:  ${duplicateDeletions.length}`);
  console.log(`IT jobs to keep:       ${keptItJobs.length}`);
  console.log(`Saved/Applied remaps:  ${remap.size}`);

  console.log("\nIT Category Breakdown (kept):");
  for (const [cat, count] of Array.from(categoryCounts.entries()).sort((a, b) => b[1] - a[1])) {
    console.log(`  - ${cat}: ${count}`);
  }

  console.log(`\nSample Non-IT jobs to delete (showing up to 25 of ${nonItDeletions.length}):`);
  for (const item of nonItDeletions.slice(0, 25)) {
    console.log(
      `  [${item.doc.source}] "${item.doc.title}" (${item.doc.company ?? "—"}) -> ${item.reason}${
        item.isReferenced ? " [REFERENCED]" : ""
      }`
    );
  }

  console.log(`\nSample Duplicate jobs to delete (showing up to 25 of ${duplicateDeletions.length}):`);
  for (const item of duplicateDeletions.slice(0, 25)) {
    console.log(
      `  [${item.duplicate.doc.source}] "${item.duplicate.doc.title}" (${item.duplicate.doc.company ?? "—"}) -> matches [${item.kept.doc.source}] (${item.matchReason})`
    );
  }

  if (dryRun) {
    console.log(
      "\nDry run complete. No database changes were made. Re-run with --apply to execute cleanup and create unique indexes."
    );
    return;
  }

  console.log("\nApplying cleanup...");

  const remappedCount = await remapReferencedJobIds(remap, refLocations);
  if (remappedCount > 0) {
    console.log(`Remapped ${remappedCount} saved/applied job references to canonical IDs.`);
  }

  const idsToDelete = [
    ...nonItDeletions.map((x) => x.doc._id),
    ...duplicateDeletions.map((x) => x.duplicate.doc._id),
  ];

  const CHUNK = 500;
  let deletedCount = 0;
  for (let i = 0; i < idsToDelete.length; i += CHUNK) {
    const batch = idsToDelete.slice(i, i + CHUNK);
    const res = await Job.deleteMany({ _id: { $in: batch } });
    deletedCount += res.deletedCount ?? 0;
  }
  console.log(`Deleted ${deletedCount} non-IT and duplicate job documents.`);

  let updatedKept = 0;
  for (let i = 0; i < keptItJobs.length; i += CHUNK) {
    const batch = keptItJobs.slice(i, i + CHUNK);
    const ops = batch.map((item) => ({
      updateOne: {
        filter: { _id: item.doc._id },
        update: {
          $set: {
            category: item.itCategory,
            ...(item.sourceCategory ? { sourceCategory: item.sourceCategory } : {}),
            ...(item.experienceLevel ? { experienceLevel: item.experienceLevel } : {}),
            dedupeKey: item.dedupeKey,
            normalizedApplyUrl: item.normalizedApplyUrl || item.doc.applyUrl,
          },
        },
      },
    }));
    const res = await Job.bulkWrite(ops, { ordered: false });
    updatedKept += res.modifiedCount ?? 0;
  }
  console.log(`Normalized ${keptItJobs.length} kept IT jobs (modified: ${updatedKept}).`);

  console.log("Synchronizing unique and query indexes on Job collection...");
  await Job.syncIndexes();
  const indexes = await Job.collection.indexes();
  console.log(
    "Active indexes:",
    indexes.map((idx) => `${idx.name} (${JSON.stringify(idx.key)}${idx.unique ? ", unique" : ""})`)
  );
  console.log("Cleanup and index creation complete.");
}

run()
  .catch((err) => {
    console.error("Cleanup script failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
  });
