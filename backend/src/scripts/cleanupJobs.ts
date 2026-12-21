import mongoose from "mongoose";
import { connectDatabase } from "../config/db.js";
import { Application } from "../models/Application.js";
import { Job } from "../models/Job.js";
import { evaluateDescriptionQuality } from "../services/descriptionQuality.js";
import {
  evaluateExperienceTier,
  type ExperienceTier,
  formatExperienceRangeBadge,
} from "../services/fresherFilter.js";
import { classifyItJob, type ITCategory } from "../services/itJobClassifier.js";
import {
  buildJobDedupeKey,
  inferExperienceLevel,
  isSpecificJobApplyUrl,
  normalizeApplyUrl,
} from "../services/jobDeduplication.js";
import { validateAndNormalizeJobUrl } from "../services/linkValidation.js";
import { safeErrorName } from "../utils/safeErrorName.js";

interface RawJobDoc {
  _id: mongoose.Types.ObjectId;
  title: string;
  company?: string | null;
  description?: string | null;
  rawDescription?: string | null;
  location?: string | null;
  workMode?: string | null;
  employmentType?: string | null;
  experienceLevel?: string | null;
  experienceTier?: ExperienceTier | null;
  minExperience?: number | null;
  maxExperience?: number | null;
  fresherFriendly?: boolean;
  category?: string | null;
  sourceCategory?: string | null;
  salary?: string | null;
  skills?: string[];
  source: string;
  externalId: string;
  applyUrl: string;
  originalUrl?: string | null;
  isActive?: boolean;
  postedDate?: Date | null;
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

async function findReferencedJobIds(): Promise<{
  referencedIds: Set<string>;
  refLocations: JobReferenceInfo[];
}> {
  const db = mongoose.connection.db!;
  const collections = await db.listCollections().toArray();
  const referencedIds = new Set<string>();
  const refLocations: JobReferenceInfo[] = [];

  const appDocs = await Application.find({})
    .select("jobId")
    .lean<Array<{ jobId: mongoose.Types.ObjectId }>>();
  for (const app of appDocs) {
    if (app.jobId) {
      referencedIds.add(app.jobId.toString());
    }
  }

  for (const colInfo of collections) {
    if (
      colInfo.name === "jobs" ||
      colInfo.name === "synclogs" ||
      colInfo.name === "synclocks" ||
      colInfo.name === "providerstates" ||
      colInfo.name === "pushsubscriptions" ||
      colInfo.name === "authtokens" ||
      colInfo.name === "notifications" ||
      colInfo.name === "notificationpreferences" ||
      colInfo.name === "notifiedjobs"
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
    `\n=== JobHund Full Cleanup (IT + Experience Tiers + Description Quality + URL Clean + Dedupe) [${
      dryRun ? "DRY RUN" : "APPLY MODE"
    }] ===`
  );

  await connectDatabase();

  const { referencedIds, refLocations } = await findReferencedJobIds();
  console.log(
    `Checked external job references: ${refLocations.length} collection fields, ${referencedIds.size} referenced job IDs.`
  );

  const allJobs = await Job.find({})
    .select(
      "_id title company description rawDescription location workMode employmentType experienceLevel experienceTier minExperience maxExperience fresherFriendly category sourceCategory salary skills source externalId applyUrl originalUrl isActive postedDate publishedAt fetchedAt createdAt"
    )
    .lean<RawJobDoc[]>();

  console.log(`Total jobs currently in database: ${allJobs.length}`);

  interface CandidateJob {
    doc: RawJobDoc;
    itCategory: ITCategory;
    sourceCategory?: string | null;
    experienceTier: ExperienceTier;
    minExperience: number | null;
    maxExperience: number | null;
    fresherFriendly: boolean;
    experienceLevel?: string | null;
    rawDescription: string | null;
    descriptionQuality: "full" | "minimal";
    hasRealDescription: boolean;
    structuredSummary: string[];
    cleanedApplyUrl: string;
    cleanedOriginalUrl: string;
    applyLinkSpecific: boolean;
    postedDate: Date;
    dedupeKey: string;
    normalizedApplyUrl: string;
  }

  const nonItDeletions: Array<{ doc: RawJobDoc; reason: string }> = [];
  const nonFresherDeletions: Array<{ doc: RawJobDoc; reason: string }> = [];
  const invalidUrlDeletions: Array<{ doc: RawJobDoc; reason: string }> = [];
  const protectedReferencedKept: Array<{ doc: RawJobDoc; reason: string }> = [];
  const candidates: CandidateJob[] = [];

  let minimalDescCount = 0;
  let fullDescCount = 0;
  let genericLinkCount = 0;

  for (const doc of allJobs) {
    const isReferenced = referencedIds.has(doc._id.toString());
    const urlCheck = validateAndNormalizeJobUrl(doc.applyUrl);

    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      if (isReferenced) {
        protectedReferencedKept.push({ doc, reason: urlCheck.reason ?? "Invalid URL" });
      } else {
        invalidUrlDeletions.push({ doc, reason: urlCheck.reason ?? "Invalid URL" });
        continue;
      }
    }

    const cleanedApplyUrl = urlCheck.normalizedUrl ?? doc.applyUrl;
    const origCheck = doc.originalUrl
      ? validateAndNormalizeJobUrl(doc.originalUrl)
      : urlCheck;
    const cleanedOriginalUrl = origCheck.normalizedUrl ?? cleanedApplyUrl;
    const applyLinkSpecific = isSpecificJobApplyUrl(cleanedApplyUrl);
    if (!applyLinkSpecific) genericLinkCount += 1;

    const sourceCat = doc.sourceCategory ?? doc.category ?? undefined;
    const itRes = classifyItJob({
      title: doc.title,
      sourceCategory: sourceCat,
      skills: doc.skills ?? [],
    });

    if (!itRes.accepted || !itRes.category) {
      if (isReferenced) {
        protectedReferencedKept.push({ doc, reason: itRes.reason });
      } else {
        nonItDeletions.push({ doc, reason: itRes.reason });
        continue;
      }
    }

    const existingText = doc.rawDescription ?? doc.description ?? "";
    const descEval = evaluateDescriptionQuality(existingText);
    if (descEval.hasRealDescription) fullDescCount += 1;
    else minimalDescCount += 1;

    const expEval = evaluateExperienceTier({
      title: doc.title,
      description: descEval.rawDescription ?? existingText,
      experience:
        typeof doc.minExperience === "number" || typeof doc.maxExperience === "number"
          ? { min: doc.minExperience ?? null, max: doc.maxExperience ?? null }
          : undefined,
      experienceText: doc.experienceLevel,
    });

    if (!expEval.accepted) {
      if (isReferenced) {
        protectedReferencedKept.push({ doc, reason: expEval.reason });
      } else {
        nonFresherDeletions.push({ doc, reason: expEval.reason });
        continue;
      }
    }

    const resolvedCategory: ITCategory = itRes.category ?? "Software Development";
    const resolvedTier: ExperienceTier = expEval.experienceTier ?? "fresher";
    const postedDate =
      doc.postedDate ?? doc.publishedAt ?? doc.fetchedAt ?? doc.createdAt ?? new Date();

    const experienceLevel =
      formatExperienceRangeBadge(
        expEval.minExperience,
        expEval.maxExperience,
        expEval.fresherFriendly
      ) ??
      doc.experienceLevel ??
      inferExperienceLevel([doc.title, doc.employmentType ?? undefined]) ??
      null;

    candidates.push({
      doc,
      itCategory: resolvedCategory,
      sourceCategory: sourceCat ?? null,
      experienceTier: resolvedTier,
      minExperience: expEval.minExperience,
      maxExperience: expEval.maxExperience,
      fresherFriendly: expEval.accepted ? expEval.fresherFriendly : false,
      experienceLevel,
      rawDescription: descEval.rawDescription,
      descriptionQuality: descEval.descriptionQuality,
      hasRealDescription: descEval.hasRealDescription,
      structuredSummary: descEval.structuredSummary,
      cleanedApplyUrl,
      cleanedOriginalUrl,
      applyLinkSpecific,
      postedDate,
      dedupeKey: buildJobDedupeKey({
        title: doc.title,
        company: doc.company,
        location: doc.location,
      }),
      normalizedApplyUrl: normalizeApplyUrl(cleanedApplyUrl),
    });
  }

  const uf = new UnionFind(candidates.length);
  const firstByExternal = new Map<string, number>();
  const firstByDedupeKey = new Map<string, number>();
  const firstByApplyUrl = new Map<string, number>();

  for (let i = 0; i < candidates.length; i += 1) {
    const c = candidates[i];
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

  const groups = new Map<number, CandidateJob[]>();
  for (let i = 0; i < candidates.length; i += 1) {
    const root = uf.find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root)!.push(candidates[i]);
  }

  const keptJobs: CandidateJob[] = [];
  const duplicateDeletions: Array<{
    duplicate: CandidateJob;
    kept: CandidateJob;
    matchReason: string;
  }> = [];
  const remap = new Map<string, mongoose.Types.ObjectId>();

  for (const group of groups.values()) {
    group.sort((a, b) => {
      const aRef = referencedIds.has(a.doc._id.toString()) ? 1 : 0;
      const bRef = referencedIds.has(b.doc._id.toString()) ? 1 : 0;
      if (aRef !== bRef) return bRef - aRef;

      const aDesc = a.hasRealDescription ? 1 : 0;
      const bDesc = b.hasRealDescription ? 1 : 0;
      if (aDesc !== bDesc) return bDesc - aDesc;

      const aActive = a.doc.isActive ? 1 : 0;
      const bActive = b.doc.isActive ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;

      const aTime = a.doc.createdAt ? new Date(a.doc.createdAt).getTime() : 0;
      const bTime = b.doc.createdAt ? new Date(b.doc.createdAt).getTime() : 0;
      return aTime - bTime;
    });

    const canonical = group[0];
    keptJobs.push(canonical);

    for (let i = 1; i < group.length; i += 1) {
      const dup = group[i];
      const reasons: string[] = [];
      if (
        `${dup.doc.source}::${dup.doc.externalId}` ===
        `${canonical.doc.source}::${canonical.doc.externalId}`
      ) {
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

  const tierCounts = { fresher: 0, entry: 0, stretch: 0 };
  for (const job of keptJobs) {
    if (job.experienceTier in tierCounts) {
      tierCounts[job.experienceTier] += 1;
    }
  }

  console.log("\n--- Summary ---");
  console.log(`Scanned total:                ${allJobs.length}`);
  console.log(`Invalid URLs to delete:       ${invalidUrlDeletions.length}`);
  console.log(`Non-IT to delete:             ${nonItDeletions.length}`);
  console.log(`Non-fresher/Senior to delete: ${nonFresherDeletions.length}`);
  console.log(`Duplicates to delete:         ${duplicateDeletions.length}`);
  console.log(`Protected saved/applied kept: ${protectedReferencedKept.length}`);
  console.log(`Kept IT jobs total:           ${keptJobs.length}`);
  console.log(`  - Fresher tier (0-1 yrs):   ${tierCounts.fresher}`);
  console.log(`  - Entry tier (2-3 yrs):     ${tierCounts.entry}`);
  console.log(`  - Stretch tier (2-5 yrs):   ${tierCounts.stretch}`);
  console.log(`Full descriptions:            ${fullDescCount}`);
  console.log(`Minimal/placeholder cleared:  ${minimalDescCount}`);
  console.log(`Generic careers links marked: ${genericLinkCount}`);

  if (dryRun) {
    console.log(
      "\nDry run complete. No database changes were made. Re-run with --apply to update and create indexes."
    );
    return;
  }

  console.log("\nApplying cleanup...");

  const remappedCount = await remapReferencedJobIds(remap, refLocations);
  if (remappedCount > 0) {
    console.log(`Remapped ${remappedCount} saved/applied job references to canonical IDs.`);
  }

  const idsToDelete = [
    ...invalidUrlDeletions.map((x) => x.doc._id),
    ...nonItDeletions.map((x) => x.doc._id),
    ...nonFresherDeletions.map((x) => x.doc._id),
    ...duplicateDeletions.map((x) => x.duplicate.doc._id),
  ];

  const CHUNK = 500;
  let deletedCount = 0;
  for (let i = 0; i < idsToDelete.length; i += CHUNK) {
    const batch = idsToDelete.slice(i, i + CHUNK);
    const res = await Job.deleteMany({ _id: { $in: batch } });
    deletedCount += res.deletedCount ?? 0;
  }
  console.log(`Deleted ${deletedCount} invalid, non-IT, senior, and duplicate job documents.`);

  let updatedKept = 0;
  for (let i = 0; i < keptJobs.length; i += CHUNK) {
    const batch = keptJobs.slice(i, i + CHUNK);
    const ops = batch.map((item) => ({
      updateOne: {
        filter: { _id: item.doc._id },
        update: {
          $set: {
            category: item.itCategory,
            sourceCategory: item.sourceCategory ?? null,
            experienceTier: item.experienceTier,
            minExperience: item.minExperience,
            maxExperience: item.maxExperience,
            fresherFriendly: item.fresherFriendly,
            experienceLevel: item.experienceLevel ?? null,
            description: item.rawDescription,
            rawDescription: item.rawDescription,
            descriptionQuality: item.descriptionQuality,
            hasRealDescription: item.hasRealDescription,
            structuredSummary: item.structuredSummary,
            applyUrl: item.cleanedApplyUrl,
            originalUrl: item.cleanedOriginalUrl,
            applyLinkSpecific: item.applyLinkSpecific,
            postedDate: item.postedDate,
            dedupeKey: item.dedupeKey,
            normalizedApplyUrl: item.normalizedApplyUrl || item.cleanedApplyUrl,
          },
        },
      },
    }));
    const res = await Job.bulkWrite(ops, { ordered: false });
    updatedKept += res.modifiedCount ?? 0;
  }
  console.log(`Normalized ${keptJobs.length} kept jobs (modified: ${updatedKept}).`);

  console.log("Synchronizing indexes across Job & Application collections...");
  await Promise.all([Job.syncIndexes(), Application.syncIndexes()]);
  console.log("Cleanup and index creation complete.");
}

run()
  .catch((err) => {
    console.error("Cleanup script failed:", safeErrorName(err));
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
  });
