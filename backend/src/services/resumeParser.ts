import yauzl from "yauzl";
const password = "Remove the password before uploading this document.";
const unreadable =
  "We couldn't read text from this file. Upload a text-based PDF or a Word document.";
const damaged = "This file looks empty or damaged";

async function checkPackage(buffer: Buffer) {
  await new Promise<void>((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return reject(error);
      let bytes = 0;
      const names = new Set<string>();
      zip.on("error", reject);
      zip.on("entry", (entry: yauzl.Entry) => {
        bytes += entry.uncompressedSize;
        if (entry.isEncrypted()) return reject(new Error(password));
        if (
          bytes > 32 * 1024 * 1024 ||
          names.size >= 1024 ||
          names.has(entry.fileName) ||
          /vbaProject\.bin$/i.test(entry.fileName)
        )
          return reject(new Error(damaged));
        names.add(entry.fileName);
        zip.readEntry();
      });
      zip.on("end", () =>
        names.has("word/document.xml") && names.has("[Content_Types].xml")
          ? resolve()
          : reject(new Error(damaged)),
      );
      zip.readEntry();
    });
  });
}
async function extract(buffer: Buffer, ext: string) {
  if (ext === "pdf") {
    if (!buffer.subarray(-2048).includes("%%EOF")) throw new Error(damaged);
    const { PDFParse } = await import("pdf-parse");
    const pdf = new PDFParse({ data: buffer, stopAtErrors: true });
    try {
      return (await pdf.getText({ pageJoiner: "", first: 100 })).text;
    } finally {
      await pdf.destroy();
    }
  }
  if (ext === "docx") {
    await checkPackage(buffer);
    const { default: mammoth } = await import("mammoth");
    return (await mammoth.extractRawText({ buffer })).value;
  }
  const { default: cfb } = await import("cfb");
  const ole = cfb.read(buffer, { type: "buffer" });
  const stream = cfb.find(ole, "WordDocument");
  if (!stream) throw new Error(damaged);
  const word = Buffer.from(stream.content);
  if (word.readUInt16LE(0) !== 0xa5ec) throw new Error(damaged);
  if (word.readUInt16LE(10) & 0x8100) throw new Error(password);
  const { default: WordExtractor } = await import("word-extractor");
  return (await new WordExtractor().extract(buffer)).getBody();
}
process.once(
  "message",
  async ({ buffer, ext }: { buffer: Buffer; ext: string }) => {
    try {
      const text = (await extract(buffer, ext))
        .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "")
        .trim()
        .slice(0, 50000);
      process.send?.(
        text ? { text } : { error: ext === "pdf" ? unreadable : damaged },
      );
    } catch (e) {
      process.send?.({
        error:
          e instanceof Error &&
          /password|encrypted/i.test(e.name + " " + e.message)
            ? password
            : damaged,
      });
    }
  },
);
