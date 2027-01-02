"use strict";

const API_BASE = "https://agent.tinyfish.ai/v1/automation";

function validateTargetUrl(value) {
  let url;
  try { url = new URL(String(value || "")); } catch { throw new Error("A valid public HTTPS target URL is required."); }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || !host ||
      host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host.endsWith(".internal") || host === "metadata.google.internal" ||
      require("node:net").isIP(host)) {
    throw new Error("TinyFish targets must be public HTTPS websites; local, private and IP-literal targets are blocked.");
  }
  return url.toString();
}

function parseSseEvent(block) {
  const data = block.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trim()).join("\n");
  if (!data || data === "[DONE]") return null;
  try { return JSON.parse(data); } catch { return null; }
}

async function runTinyFishAgent({ url, goal, apiKey, timeoutMs = 120000, fetchImpl = globalThis.fetch } = {}) {
  const target = validateTargetUrl(url);
  const instruction = String(goal || "").trim();
  if (instruction.length < 8 || instruction.length > 4000) throw new Error("TinyFish goal must contain 8 to 4,000 characters.");
  const key = String(apiKey || "").trim();
  if (!key || key.length > 4096) throw new Error("TinyFish API key is not configured.");
  if (typeof fetchImpl !== "function") throw new Error("HTTP fetch is unavailable in this runtime.");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error("TinyFish request timed out.")), Math.max(5000, Math.min(180000, Number(timeoutMs) || 120000)));
  try {
    const response = await fetchImpl(API_BASE + "/run-sse", {
      method: "POST",
      headers: { "X-API-Key": key, "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ url: target, goal: instruction }),
      signal: controller.signal,
      redirect: "error"
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error("TinyFish API rejected the run (" + response.status + "). " + detail.slice(0, 300));
    }
    if (!response.body || typeof response.body[Symbol.asyncIterator] !== "function") {
      throw new Error("TinyFish returned no readable event stream.");
    }
    let buffer = "", lastEvent = null;
    for await (const chunk of response.body) {
      buffer += Buffer.from(chunk).toString("utf8");
      let boundary;
      while ((boundary = buffer.search(/\r?\n\r?\n/)) >= 0) {
        const block = buffer.slice(0, boundary);
        const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/)[0];
        buffer = buffer.slice(boundary + separator.length);
        const event = parseSseEvent(block);
        if (!event) continue;
        lastEvent = event;
        if (event.type === "FAILED" || event.type === "ERROR") throw new Error(String(event.message || event.error || "TinyFish automation failed.").slice(0, 500));
        if (event.type === "COMPLETE") {
          return { provider: "TinyFish TinyAgent", runId: event.run_id || null, status: event.status || "COMPLETED", result: event.result ?? null, completedAt: new Date().toISOString() };
        }
      }
    }
    if (buffer.trim()) {
      const event = parseSseEvent(buffer);
      if (event) lastEvent = event;
    }
    throw new Error(lastEvent?.message || "TinyFish stream ended without a COMPLETE event; the run is not marked successful.");
  } catch (error) {
    if (controller.signal.aborted) throw new Error("TinyFish automation timed out or was cancelled.");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { runTinyFishAgent, validateTargetUrl, parseSseEvent };
