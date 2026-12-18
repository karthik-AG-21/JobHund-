import {PDFDocument} from "pdf-lib"
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { connectDatabase } from "../config/db.js";
import { env } from "../config/env.js";
import { Application } from "../models/Application.js";
import { Job } from "../models/Job.js";
import { User } from "../models/User.js";
import { safeErrorName } from "../utils/safeErrorName.js";
import { signAuthJwt } from "../utils/tokens.js";

async function runApplicationTests() {
  await connectDatabase();
  await Application.syncIndexes();

  const suffix = Date.now();
  const userA = await User.create({
    fullName: "Student A",
    email: `student-a-${suffix}@example.com`,
    passwordHash: "hash",
    role: "user",
    isVerified: true,
    verifiedAt: new Date(),
  });
  const userB = await User.create({
    fullName: "Student B",
    email: `student-b-${suffix}@example.com`,
    passwordHash: "hash",
    role: "user",
    isVerified: true,
    verifiedAt: new Date(),
  });

  const testJob = await Job.create({
    title: "Junior Software Engineer (0-2 Yrs)",
    company: "TestCo",
    description: "Entry-level developer role",
    location: "Remote",
    workMode: "remote",
    employmentType: "Full-time",
    experienceLevel: "0–2 yrs",
    minExperience: 0,
    maxExperience: 2,
    fresherFriendly: true,
    category: "Software Development",
    skills: ["TypeScript"],
    source: "lever",
    externalId: `app-test-${suffix}`,
    originalUrl: `https://example.com/apply/app-test-${suffix}`,
    applyUrl: `https://example.com/apply/app-test-${suffix}`,
    dedupeKey: `junior software engineer 0 2 yrs|testco|remote-${suffix}`,
    normalizedApplyUrl: `https://example.com/apply/app-test-${suffix}`,
    postedDate: new Date(),
    fetchedAt: new Date(),
    isActive: true,
  });

  const app = createApp();
  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const cookieA = `${env.COOKIE_NAME}=${signAuthJwt({ sub: userA._id.toString(), tokenVersion: 0 })}`;
  const cookieB = `${env.COOKIE_NAME}=${signAuthJwt({ sub: userB._id.toString(), tokenVersion: 0 })}`;
  const jobId = testJob._id.toString();

  try {
    // 1. Unauthenticated access rejected
    const unauth = await fetch(`${baseUrl}/api/applications`);
    assert.equal(unauth.status, 401);

    // 2. View creates "viewed"
    const viewRes = await fetch(`${baseUrl}/api/applications/view`, {
      method: "POST",
      headers: { cookie: cookieA, "Content-Type": "application/json" },
      body: JSON.stringify({ jobId }),
    });
    assert.equal(viewRes.status, 201);
    const viewJson = (await viewRes.json()) as { application: { status: string } };
    assert.equal(viewJson.application.status, "viewed");

    // 3. Save advances viewed -> saved
    const saveRes = await fetch(`${baseUrl}/api/applications/save`, {
      method: "POST",
      headers: { cookie: cookieA, "Content-Type": "application/json" },
      body: JSON.stringify({ jobId }),
    });
    assert.equal(saveRes.status, 200);
    const saveJson = (await saveRes.json()) as { application: { status: string } };
    assert.equal(saveJson.application.status, "saved");

    // 4. Calling view again must NOT lower saved -> viewed
    const reViewRes = await fetch(`${baseUrl}/api/applications/view`, {
      method: "POST",
      headers: { cookie: cookieA, "Content-Type": "application/json" },
      body: JSON.stringify({ jobId }),
    });
    assert.equal(reViewRes.status, 200);
    const reViewJson = (await reViewRes.json()) as { application: { status: string } };
    assert.equal(reViewJson.application.status, "saved");

    const denied = await fetch(baseUrl+"/api/applications/apply-click", {
      method:"POST", headers:{cookie:cookieA,"Content-Type":"application/json"},
      body:JSON.stringify({jobId})
    })
    assert.equal(denied.status,403)
    assert.equal((await denied.json() as {code:string}).code,"PROFILE_INCOMPLETE")
    await User.updateOne({_id:userA._id},{$set:{primaryStack:"Frontend",skills:["React","CSS","HTML"],education:"BSc"}})

    const resumeUrl=baseUrl+"/api/auth/profile/resume"
    async function upload(data:Uint8Array){
      const form=new FormData()
      form.append("resume",new Blob([Uint8Array.from(data)],{type:"application/pdf"}),"candidate.pdf")
      return fetch(resumeUrl,{method:"POST",headers:{cookie:cookieA},body:form})
    }
    const pdf=await PDFDocument.create()
    pdf.addPage().drawText("Frontend developer with HTML, CSS and React")
    const document=await pdf.save()
    assert.equal((await upload(Buffer.alloc(5*1024*1024+1))).status,413)
    assert.equal((await upload(document)).status,200)
    assert.equal((await upload(Buffer.from("MZ"))).status,400)
    assert.equal((await fetch(resumeUrl,{headers:{cookie:cookieB}})).status,404)
    await fetch(resumeUrl,{method:"DELETE",headers:{cookie:cookieB}})
    const owner=await fetch(resumeUrl,{headers:{cookie:cookieA}})
    assert.equal(owner.status,200)
    assert.equal(owner.headers.get("content-type"),"application/pdf")
    assert.deepEqual(new Uint8Array(await owner.arrayBuffer()),document)
    const profile=await fetch(baseUrl+"/api/auth/profile",{headers:{cookie:cookieA}})
    assert.equal(profile.status, 200)
    assert.doesNotMatch(JSON.stringify(await profile.json()), /Frontend developer/)
    const stored = await User.findById(userA._id).select("+resume")
    assert.match(stored?.resume ?? "", /Frontend developer/)

    // 5. Apply-click sets "apply_clicked"
    const clickRes = await fetch(`${baseUrl}/api/applications/apply-click`, {
      method: "POST",
      headers: { cookie: cookieA, "Content-Type": "application/json" },
      body: JSON.stringify({ jobId }),
    });
    assert.equal(clickRes.status, 200);
    const clickJson = (await clickRes.json()) as { application: { status: string } };
    assert.equal(clickJson.application.status, "apply_clicked");

    // 6. PATCH updates status to applied + notes + statusHistory
    const patchRes = await fetch(`${baseUrl}/api/applications/${jobId}`, {
      method: "PATCH",
      headers: { cookie: cookieA, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "applied", notes: "Submitted via portal" }),
    });
    assert.equal(patchRes.status, 200);
    const patchJson = (await patchRes.json()) as {
      application: { status: string; notes: string; statusHistory: Array<{ status: string }> };
    };
    assert.equal(patchJson.application.status, "applied");
    assert.equal(patchJson.application.notes, "Submitted via portal");
    assert.ok(patchJson.application.statusHistory.some((h) => h.status === "applied"));

    // 7. Apply-click again must NOT lower "applied" -> "apply_clicked"
    const reClickRes = await fetch(`${baseUrl}/api/applications/apply-click`, {
      method: "POST",
      headers: { cookie: cookieA, "Content-Type": "application/json" },
      body: JSON.stringify({ jobId }),
    });
    const reClickJson = (await reClickRes.json()) as { application: { status: string } };
    assert.equal(reClickJson.application.status, "applied");

    // 8. Batch status check
    const batchRes = await fetch(`${baseUrl}/api/applications/status?jobIds=${jobId}`, {
      headers: { cookie: cookieA },
    });
    assert.equal(batchRes.status, 200);
    const batchJson = (await batchRes.json()) as {
      statuses: Record<string, { status: string }>;
    };
    assert.equal(batchJson.statuses[jobId]?.status, "applied");

    // 9. Privacy: User B sees 0 applications and cannot delete User A's record
    const listB = await fetch(`${baseUrl}/api/applications`, {
      headers: { cookie: cookieB },
    });
    const listBJson = (await listB.json()) as { applications: unknown[] };
    assert.equal(listBJson.applications.length, 0);

    const delB = await fetch(`${baseUrl}/api/applications/${jobId}`, {
      method: "DELETE",
      headers: { cookie: cookieB },
    });
    assert.equal(delB.status, 404);

    // 10. User A lists and deletes own application
    const listA = await fetch(`${baseUrl}/api/applications?status=applied`, {
      headers: { cookie: cookieA },
    });
    const listAJson = (await listA.json()) as {
      applications: unknown[];
      stats: { totalTracked: number; appliedThisWeek: number };
    };
    assert.equal(listAJson.applications.length, 1);
    assert.equal(listAJson.stats.totalTracked, 1);
    assert.equal(listAJson.stats.appliedThisWeek, 1);

    const delA = await fetch(`${baseUrl}/api/applications/${jobId}`, {
      method: "DELETE",
      headers: { cookie: cookieA },
    });
    assert.equal(delA.status, 200);

    pdf.addPage().drawText("Updated resume")
    assert.equal((await upload(await pdf.save())).status,200)
    const replacement=await fetch(resumeUrl,{headers:{cookie:cookieA}})
    assert.notEqual(replacement.headers.get("content-disposition"),owner.headers.get("content-disposition"))
    assert.equal((await fetch(resumeUrl,{method:"DELETE",headers:{cookie:cookieA}})).status,200)
    assert.equal((await fetch(resumeUrl,{headers:{cookie:cookieA}})).status,404)
    assert.equal((await fetch(baseUrl+"/api/applications/apply-click",{method:"POST",headers:{cookie:cookieA,"Content-Type":"application/json"},body:JSON.stringify({jobId})})).status,403)
    console.log("ALL APPLICATION TRACKING API TESTS PASSED.");
  } finally {
    server.close();
    await Application.deleteMany({ userId: { $in: [userA._id, userB._id] } });
    await Job.deleteOne({ _id: testJob._id });
    await User.deleteMany({ _id: { $in: [userA._id, userB._id] } });
  }
}

runApplicationTests()
  .catch((err) => {
    console.error("APPLICATION TEST FAILED:", safeErrorName(err));
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await mongoose.disconnect();
    } catch (err) {
      console.error("Failed to disconnect after application tests:", safeErrorName(err));
      process.exitCode = 1;
    }
  });
