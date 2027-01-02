"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");
const { encryptionKey } = require("./run");

const MAGIC = Buffer.from("AZADBK01");

async function decryptBackup(inputPath, outputPath) {
  const input = path.resolve(inputPath);
  const output = path.resolve(outputPath);
  if (input === output) throw new Error("Input and output paths must be different.");
  const stat = fs.statSync(input);
  if (!stat.isFile() || stat.size <= 36) throw new Error("Encrypted backup file is invalid or empty.");
  const fd = fs.openSync(input, "r");
  const header = Buffer.alloc(20);
  const tag = Buffer.alloc(16);
  try {
    if (fs.readSync(fd, header, 0, 20, 0) !== 20) throw new Error("Encrypted backup header is truncated.");
    if (!header.subarray(0, 8).equals(MAGIC)) throw new Error("Unknown encrypted backup format.");
    if (fs.readSync(fd, tag, 0, 16, stat.size - 16) !== 16) throw new Error("Encrypted backup authentication tag is missing.");
  } finally {
    fs.closeSync(fd);
  }
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), header.subarray(8, 20));
  decipher.setAuthTag(tag);
  const destination = fs.createWriteStream(output, { flags: "wx", mode: 0o600 });
  try {
    await pipeline(
      fs.createReadStream(input, { start: 20, end: stat.size - 17 }),
      decipher,
      destination
    );
    return { output, bytes: fs.statSync(output).size, authenticated: true };
  } catch (error) {
    destination.destroy();
    await fs.promises.rm(output, { force: true }).catch(() => {});
    throw new Error("Backup authentication/decryption failed; plaintext output was removed. " + error.message);
  }
}

if (require.main === module) {
  const [, , input, output] = process.argv;
  if (!input || !output) {
    console.error("Usage: BACKUP_ENCRYPTION_KEY=<key> node decrypt.js <backup.dump.aes> <recovery.dump>");
    process.exitCode = 2;
  } else {
    decryptBackup(input, output)
      .then((result) => console.log(JSON.stringify(result)))
      .catch((error) => { console.error("Restore preparation failed:", error.message); process.exitCode = 1; });
  }
}

module.exports = { decryptBackup };
