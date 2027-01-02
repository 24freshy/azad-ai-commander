"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const https = require("node:https");
const { spawn } = require("node:child_process");
const { Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");

const MAGIC = Buffer.from("AZADBK01");
const EMPTY_SHA256 = crypto.createHash("sha256").update("").digest("hex");

function required(name) {
  const value = process.env[name];
  if (!value || !String(value).trim()) throw new Error("Missing required environment variable: " + name);
  return String(value).trim();
}

function postgresEnvironment(databaseUrl, baseEnv = process.env) {
  const parsed = new URL(databaseUrl);
  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
    throw new Error("DATABASE_URL must use the postgres:// or postgresql:// scheme.");
  }
  const env = { ...baseEnv };
  delete env.DATABASE_URL;
  env.PGHOST = parsed.hostname;
  env.PGPORT = parsed.port || "5432";
  env.PGDATABASE = decodeURIComponent(parsed.pathname.startsWith("/") ? parsed.pathname.slice(1) : parsed.pathname);
  env.PGUSER = decodeURIComponent(parsed.username);
  env.PGPASSWORD = decodeURIComponent(parsed.password);
  const queryEnv = {
    sslmode: "PGSSLMODE",
    application_name: "PGAPPNAME",
    connect_timeout: "PGCONNECT_TIMEOUT",
    options: "PGOPTIONS",
    sslrootcert: "PGSSLROOTCERT",
    sslcert: "PGSSLCERT",
    sslkey: "PGSSLKEY",
    target_session_attrs: "PGTARGETSESSIONATTRS"
  };
  for (const [parameter, variable] of Object.entries(queryEnv)) {
    const value = parsed.searchParams.get(parameter);
    if (value !== null) env[variable] = value;
  }
  return env;
}

function encryptionKey() {
  const raw = required("BACKUP_ENCRYPTION_KEY");
  const key = /^[a-f0-9]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("BACKUP_ENCRYPTION_KEY must decode to exactly 32 bytes (AES-256).");
  return key;
}

function hmac(key, value, encoding) {
  return crypto.createHmac("sha256", key).update(value, "utf8").digest(encoding);
}

function signingKey(secret, date, region) {
  const kDate = hmac("AWS4" + secret, date);
  const kRegion = crypto.createHmac("sha256", kDate).update(region).digest();
  const kService = crypto.createHmac("sha256", kRegion).update("s3").digest();
  return crypto.createHmac("sha256", kService).update("aws4_request").digest();
}

function requestObject({ method, bucket, key, region, namespace, accessKey, secretKey, body, contentHash, metadataSha256 }) {
  return new Promise((resolve, reject) => {
    const host = namespace + ".compat.objectstorage." + region + ".oraclecloud.com";
    const encodedPath = "/" + encodeURIComponent(bucket) + "/" + key.split("/").map(encodeURIComponent).join("/");
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const date = amzDate.slice(0, 8);
    const metadataHeader = metadataSha256 ? "x-amz-meta-sha256:" + metadataSha256 + "\n" : "";
    const canonicalHeaders = "host:" + host + "\n" +
      "x-amz-content-sha256:" + contentHash + "\n" +
      "x-amz-date:" + amzDate + "\n" + metadataHeader;
    const signedHeaders = "host;x-amz-content-sha256;x-amz-date" +
      (metadataSha256 ? ";x-amz-meta-sha256" : "");
    const canonicalRequest = [method, encodedPath, "", canonicalHeaders, signedHeaders, contentHash].join("\n");
    const scope = date + "/" + region + "/s3/aws4_request";
    const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope,
      crypto.createHash("sha256").update(canonicalRequest).digest("hex")].join("\n");
    const signature = crypto.createHmac("sha256", signingKey(secretKey, date, region))
      .update(stringToSign).digest("hex");
    const authorization = "AWS4-HMAC-SHA256 Credential=" + accessKey + "/" + scope +
      ", SignedHeaders=" + signedHeaders + ", Signature=" + signature;
    const req = https.request({
      hostname: host, method, path: encodedPath,
      headers: {
        Host: host, Authorization: authorization,
        "x-amz-date": amzDate, "x-amz-content-sha256": contentHash,
        ...(metadataSha256 ? { "x-amz-meta-sha256": metadataSha256 } : {}),
        ...(body ? { "Content-Length": String(fs.statSync(body.path).size), "Content-Type": "application/octet-stream" } : {})
      },
      timeout: 120000
    }, (res) => {
      let response = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { response += chunk.slice(0, 2048); });
      res.on("end", () => resolve({ statusCode: res.statusCode, response, headers: res.headers }));
    });
    req.on("timeout", () => req.destroy(new Error("Oracle Object Storage request timed out.")));
    req.on("error", reject);
    if (body) {
      const input = fs.createReadStream(body.path);
      input.on("error", reject);
      input.pipe(req);
    } else req.end();
  });
}

async function sha256File(file) {
  const hash = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

function verifyUploadedObject(response, expected) {
  const headers = response && response.headers ? response.headers : {};
  const remoteBytes = Number(headers["content-length"]);
  const remoteSha256 = headers["x-amz-meta-sha256"];
  if (!response || response.statusCode !== 200 || !Number.isSafeInteger(remoteBytes) ||
      remoteBytes !== expected.size || remoteSha256 !== expected.sha256) {
    throw new Error("Backup upload verification failed: remote object status, size, or SHA-256 metadata did not match the uploaded artifact.");
  }
  return true;
}

async function runBackup() {
  const databaseUrl = required("DATABASE_URL");
  const namespace = required("OCI_OBJECT_STORAGE_NAMESPACE");
  const bucket = required("OCI_OBJECT_STORAGE_BUCKET");
  const region = required("OCI_OBJECT_STORAGE_REGION");
  const accessKey = required("OCI_OBJECT_STORAGE_ACCESS_KEY");
  const secretKey = required("OCI_OBJECT_STORAGE_SECRET_KEY");
  const key = encryptionKey();
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const objectKey = "azad-commander/" + now.toISOString().slice(0, 10) + "/commander-" + stamp + ".dump.aes";
  const tempFile = path.join(os.tmpdir(), "azad-backup-" + crypto.randomUUID() + ".aes");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const output = fs.createWriteStream(tempFile, { mode: 0o600, flags: "wx" });
  output.write(Buffer.concat([MAGIC, iv]));
  const encryptor = new Transform({
    transform(chunk, _encoding, callback) {
      try { callback(null, cipher.update(chunk)); } catch (error) { callback(error); }
    },
    flush(callback) {
      try {
        const final = cipher.final();
        if (final.length) this.push(final);
        this.push(cipher.getAuthTag());
        callback();
      } catch (error) { callback(error); }
    }
  });

  let stderr = "";
  const childEnv = postgresEnvironment(databaseUrl);
  const child = spawn("pg_dump", ["--format=custom", "--no-owner", "--no-acl", "--file=-"], {
    stdio: ["ignore", "pipe", "pipe"], env: childEnv
  });
  const childExit = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-4000); });
  try {
    await pipeline(child.stdout, encryptor, output);
    const exitCode = await childExit;
    if (exitCode !== 0) throw new Error("pg_dump failed (" + exitCode + "): " + stderr);
    const size = fs.statSync(tempFile).size;
    if (size <= MAGIC.length + 12 + 16) throw new Error("Encrypted dump is unexpectedly empty.");
    const payloadHash = await sha256File(tempFile);
    const uploaded = await requestObject({
      method: "PUT", bucket, key: objectKey, region, namespace, accessKey, secretKey,
      body: { path: tempFile }, contentHash: payloadHash, metadataSha256: payloadHash
    });
    if (uploaded.statusCode < 200 || uploaded.statusCode >= 300) {
      throw new Error("Oracle Object Storage upload failed with HTTP " + uploaded.statusCode + ".");
    }
    const verified = await requestObject({
      method: "HEAD", bucket, key: objectKey, region, namespace, accessKey, secretKey,
      body: null, contentHash: EMPTY_SHA256
    });
    verifyUploadedObject(verified, { size, sha256: payloadHash });
    console.log(JSON.stringify({
      ok: true, objectKey, encryptedBytes: size, sha256: payloadHash,
      encryption: "AES-256-GCM", uploadVerified: true, createdAt: now.toISOString()
    }));
  } finally {
    cipher.destroy();
    output.destroy();
    child.kill("SIGTERM");
    await fs.promises.rm(tempFile, { force: true }).catch(() => {});
  }
}

if (require.main === module) {
  runBackup().catch((error) => {
    console.error("Backup failed:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { encryptionKey, postgresEnvironment, signingKey, sha256File, verifyUploadedObject, runBackup };
