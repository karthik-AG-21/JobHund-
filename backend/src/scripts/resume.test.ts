import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { Document, Paragraph, Packer } from "docx";
import cfb from "cfb";
import { parseResume, maxBytes } from "../services/resume.js";
import { updateProfileSchema } from "../validators/authSchemas.js";

const sample = "Frontend developer with React and CSS";
async function pdf(scanned = false) {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  if (scanned) {
    const image=await doc.embedPng("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
    page.drawImage(image,{x:5,y:5,width:200,height:200})
  }
  else page.drawText(sample);
  return Buffer.from(await doc.save());
}
// Word 97 FIB with a single UTF-16 piece in the 0Table stream.
function legacy(locked = false) {
  const container = cfb.utils.cfb_new();
  const word = Buffer.alloc(4096);
  const table = Buffer.alloc(4096);
  word.writeUInt16LE(0xa5ec);
  word.writeUInt16LE(0xc1, 2);
  word.writeUInt16LE(locked ? 0x100 : 0, 10);
  word.writeUInt32LE(1024, 24);
  word.writeUInt32LE(1024 + sample.length * 2, 28);
  word.writeUInt32LE(sample.length, 76);
  word.writeUInt32LE(21, 0x1a6);
  word.write(sample, 1024, "utf16le");
  table[0] = 2;
  table.writeUInt32LE(16, 1);
  table.writeUInt32LE(sample.length, 9);
  table.writeUInt32LE(1024, 15);
  cfb.utils.cfb_add(container, "WordDocument", word);
  cfb.utils.cfb_add(container, "0Table", table);
  return Buffer.from(cfb.write(container, { type: "buffer" }));
}
test("extract real PDF and both Word formats", async () => {
  const docx = await Packer.toBuffer(
    new Document({ sections: [{ children: [new Paragraph(sample)] }] }),
  );
  for (const [name, data] of [
    ["a.pdf", await pdf()],
    ["a.doc", legacy()],
    ["a.docx", docx],
  ] as const) {
    const parsed = await parseResume(data, name);
    assert.equal(parsed.text, sample, name);
  }
});
test("reject other formats, mismatches, double extensions, legacy text injection and oversize", async () => {
  const data = await pdf();
  for (const name of [
    "cv.pdf.exe",
    "a.exe.pdf",
    "a.txt",
    "a.zip",
    "a.docx",
    "a.doc",
    "a.rtf",
  ])
    await assert.rejects(parseResume(data, name), /Only PDF/);
  await assert.rejects(
    parseResume(Buffer.from("MZprogram"), "a.pdf"),
    /Only PDF/,
  );
  await assert.rejects(
    parseResume(Buffer.from("not a pdf"), "a.pdf"),
    /Only PDF/,
  );
  await assert.rejects(
    parseResume(Buffer.alloc(maxBytes + 1), "a.pdf"),
    /larger/,
  );
  assert.equal(
    updateProfileSchema.safeParse({ resume: sample }).success,
    false,
  );
});
test("empty, corrupted, encrypted, and image-only documents fail safely", async () => {
  for (const content of ["", "%PDF-1.6\ncorrupt\n%%EOF"])
    await assert.rejects(parseResume(Buffer.from(content), "a.pdf"), /damaged/);
  await assert.rejects(parseResume(legacy(true), "a.doc"), /password/);
  await assert.rejects(
    parseResume(Buffer.from("PK\x03\x04broken"), "a.docx"),
    /damaged/,
  );
  await assert.rejects(
    parseResume(await pdf(true), "a.pdf"),
    /couldn't read text/,
  );
});
