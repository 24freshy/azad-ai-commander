const express = require("express");
const path = require("path");
const crypto = require("crypto");
const dns = require("node:dns").promises;
const net = require("node:net");
const { TokenVault } = require("./lib/token-vault");
const { AgentRuntime, AGENT_DEFINITIONS, validateTaskType, validateWorkflow } = require("./lib/agent-runtime");
const { resolveCommanderTask, resolveCommanderWorkflow } = require("./lib/command-router");
const { PLANNER_SYSTEM_PROMPT, validatePlannerOutput } = require("./lib/ai-planner");
const app = express();
const PORT = process.env.PORT || 8080;
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});
app.use(express.static(path.join(__dirname, "public")));

const integrations = [
  { id: "youtube", name: "YouTube Data API", provider: "Google", required: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI"], docs: "https://console.cloud.google.com/apis/library/youtube.googleapis.com" },
  { id: "youtube_analytics", name: "YouTube Analytics API", provider: "Google", required: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI"], docs: "https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com" },
  { id: "search_console", name: "Google Search Console", provider: "Google", required: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI"], docs: "https://console.cloud.google.com/apis/library/searchconsole.googleapis.com" },
  { id: "gmail", name: "Gmail (Read-only Inbox)", provider: "Google", required: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI"], docs: "https://console.cloud.google.com/apis/library/gmail.googleapis.com" },
  { id: "meta", name: "Facebook / Instagram Graph API", provider: "Meta", required: ["META_APP_ID", "META_APP_SECRET", "META_REDIRECT_URI"], docs: "https://developers.facebook.com/apps/" },
  { id: "gemini", name: "Gemini AI", provider: "Google AI", required: ["GEMINI_API_KEY"], docs: "https://aistudio.google.com/app/apikey" },
  { id: "groq", name: "Groq AI", provider: "Groq", required: ["GROQ_API_KEY"], docs: "https://console.groq.com/keys" },
  { id: "apify", name: "Apify Actors API", provider: "Apify", required: ["APIFY_API_TOKEN"], docs: "https://console.apify.com/settings/integrations" },
  { id: "timesfm_worker", name: "TimesFM 2.5 Forecast Worker", provider: "Google Research TimesFM", required: ["TIMESFM_WORKER_URL", "TIMESFM_WORKER_API_KEY"], docs: "https://github.com/google-research/timesfm" },
  { id: "youtube_skill_pack", name: "YouTube Agent Skill Runner", provider: "YouTube Agent Skill", required: ["YOUTUBE_SKILL_RUNNER_URL", "YOUTUBE_SKILL_RUNNER_TOKEN"], docs: "https://github.com/utillayer/youtube-agent-skill" },
  { id: "open_generative_ai", name: "Open Generative AI Media Service", provider: "Open Generative AI", required: ["OPEN_GENERATIVE_AI_BASE_URL", "OPEN_GENERATIVE_AI_API_KEY"], docs: "https://github.com/Anil-matcha/Open-Generative-AI" },
  { id: "sellbird", name: "Sellbird MCP Bridge", provider: "Sellbird", required: ["SELLBIRD_MCP_BRIDGE_URL", "SELLBIRD_AGENT_TOKEN"], docs: "https://github.com/ethanplusai/sellbird" },
  { id: "moneyprinterturbo", name: "MoneyPrinterTurbo Video Engine", provider: "MoneyPrinterTurbo", required: ["MONEYPRINTERTURBO_BASE_URL", "MONEYPRINTERTURBO_API_KEY"], docs: "https://github.com/harry0703/MoneyPrinterTurbo" },
  { id: "azad_web_agent_worker", name: "AZAD AI Web Agent Worker", provider: "Self-hosted Playwright", required: ["AZAD_WEB_AGENT_WORKER_URL", "AZAD_WEB_AGENT_WORKER_TOKEN"], docs: "https://playwright.dev/docs/docker" },
  { id: "secure_vault", name: "Encrypted Google Token Vault", provider: "Render PostgreSQL", required: ["DATABASE_URL", "TOKEN_ENCRYPTION_KEY"], docs: "https://render.com/docs/databases" },
  { id: "oracle_object_storage", name: "Oracle Cloud Object Storage (Encrypted Backups)", provider: "Oracle Cloud Infrastructure", required: ["OCI_OBJECT_STORAGE_NAMESPACE", "OCI_OBJECT_STORAGE_BUCKET", "OCI_OBJECT_STORAGE_REGION", "OCI_OBJECT_STORAGE_ACCESS_KEY", "OCI_OBJECT_STORAGE_SECRET_KEY"], docs: "https://docs.oracle.com/en-us/iaas/Content/Object/Tasks/s3compatibleapi.htm" }
];
const modules = [
  { id: "youtube", name: "YouTube Studio", status: "partial_read_only", description: "Google OAuth handoff and read-only channel analytics are implemented; upload and publishing automation are not implemented." },
  { id: "video", name: "Video Production", status: "missing_worker_connection", description: "MoneyPrinterTurbo and the Cloud Run renderer are not connected; authenticated render-job dispatch and output verification are not available." },
  { id: "seo", name: "SEO Command", status: "partial_search_console_read_only", description: "Search Console properties and query reports are implemented; on-page editing and indexing automation are not implemented." },
  { id: "social", name: "Social Command", status: "missing_meta_integration", description: "Meta OAuth, account connection, composer and publishing automation are not implemented." },
  { id: "analytics", name: "Analytics", status: "partial_read_only", description: "YouTube Analytics and Search Console read-only reports require Google account authorization." },
  { id: "timesfm", name: "TimesFM Forecasting", status: "missing_worker_connection", description: "TimesFM 2.5 forecasting worker is not connected; no forecast inference is available." },
  { id: "youtube_skill_runner", name: "YouTube Agent Skill Runner", status: "not_installed", description: "The pinned isolated runner container is implemented and CI-tested; its worker host and encrypted Commander credentials are not yet configured." },
  { id: "open_generative_ai", name: "Open Generative AI", status: "missing_worker_connection", description: "The separate media studio has no authenticated service bridge connected." },
  { id: "sellbird", name: "Sellbird Sales Development", status: "missing_mcp_bridge", description: "Sellbird has no authenticated MCP bridge; prospect execution and mailbox actions are unavailable." },
  { id: "azad_web_agent", name: "AZAD AI Web Agent", status: "planned", description: "Independent Playwright/Chromium worker is deployed; encrypted connection and live browser verification are required before read-only queue activation." }
];
const YOUTUBE_SKILL_REVISION = "e0ac1e7476e71bed780a6e2ae19a929e40146c87";
const YOUTUBE_SKILL_TOOLS = ["hookscore", "scriptcheck", "title", "sourcekit", "deadair", "chapters", "retention", "shorts", "swipe"];
function integrationStatus(item) {
  const configured = item.required.every((key) => Boolean(secretValue(key)));
  const googleScopes = String(googleTokens?.scope || "").split(/\s+/).filter(Boolean);
  const googleScopeByIntegration = { youtube: "https://www.googleapis.com/auth/youtube.readonly", youtube_analytics: "https://www.googleapis.com/auth/yt-analytics.readonly", search_console: "https://www.googleapis.com/auth/webmasters.readonly", gmail: "https://www.googleapis.com/auth/gmail.readonly" };
  const verified = item.id === "apify" ? Boolean(runtimeSecrets.APIFY_API_TESTED)
    : Object.hasOwn(googleScopeByIntegration, item.id) ? Boolean(googleAccount && googleTokens && googleScopes.includes(googleScopeByIntegration[item.id]))
    : item.id === "youtube_skill_pack" ? Boolean(runtimeSecrets.YOUTUBE_SKILL_RUNNER_TESTED)
    : item.id === "azad_web_agent_worker" ? Boolean(runtimeSecrets.AZAD_WEB_AGENT_WORKER_TESTED && AGENT_DEFINITIONS.find(agent => agent.id === "azad_web_agent")?.status === "active")
    : item.id === "gemini" ? runtimeSecrets.AI_PROVIDER_TESTED === "gemini"
    : item.id === "groq" ? runtimeSecrets.AI_PROVIDER_TESTED === "groq"
    : item.id === "secure_vault" ? Boolean(vaultOperational)
    : item.id === "oracle_object_storage" ? Boolean(runtimeSecrets.OCI_OBJECT_STORAGE_TESTED) : false;
  return { id: item.id, name: item.name, provider: item.provider, status: verified ? "verified" : configured ? "credentials_present" : "needs_credentials", verified, required: [...item.required], missing: item.required.filter((key) => !secretValue(key)), docs: item.docs };
}

const GOOGLE_SCOPES = [
  "openid",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
  "https://www.googleapis.com/auth/webmasters.readonly",
  "https://www.googleapis.com/auth/gmail.readonly"
];
let googleAccount = null;
let googleTokens = null;
let googleSessionId = null;
let tokenVault = null;
let vaultOperational = false;
let vaultError = null;
let runtimeSecrets = {};
let agentRuntime = null;
let agentRuntimeError = null;
const ALLOWED_SETUP_SECRETS = new Set(["AZAD_WEB_AGENT_WORKER_URL", "AZAD_WEB_AGENT_WORKER_TOKEN", "GEMINI_API_KEY", "GROQ_API_KEY", "META_APP_ID", "META_APP_SECRET", "APIFY_API_TOKEN", "MONEYPRINTERTURBO_BASE_URL", "MONEYPRINTERTURBO_API_KEY", "TIMESFM_WORKER_URL", "TIMESFM_WORKER_API_KEY", "YOUTUBE_SKILL_RUNNER_URL", "YOUTUBE_SKILL_RUNNER_TOKEN", "OPEN_GENERATIVE_AI_BASE_URL", "OPEN_GENERATIVE_AI_API_KEY", "SELLBIRD_MCP_BRIDGE_URL", "SELLBIRD_AGENT_TOKEN", "OCI_OBJECT_STORAGE_NAMESPACE", "OCI_OBJECT_STORAGE_BUCKET", "OCI_OBJECT_STORAGE_REGION", "OCI_OBJECT_STORAGE_ACCESS_KEY", "OCI_OBJECT_STORAGE_SECRET_KEY"]);
function secretValue(key) { return runtimeSecrets[key] || process.env[key] || ""; }
function vaultConfigured() {
  return Boolean(process.env.DATABASE_URL && process.env.TOKEN_ENCRYPTION_KEY);
}
async function persistGoogleState() {
  if (!vaultConfigured()) return;
  if (!tokenVault || !vaultOperational) throw new Error("Encrypted token vault is configured but not connected; refusing memory-only OAuth storage.");
  await tokenVault.save({ googleTokens, googleAccount, googleSessionId, savedAt: new Date().toISOString() });
}
async function initializeVault() {
  if (!vaultConfigured()) return;
  try {
    tokenVault = new TokenVault();
    const saved = await tokenVault.initialize();
    if (saved?.googleTokens && saved?.googleAccount && saved?.googleSessionId) {
      googleTokens = saved.googleTokens;
      googleAccount = saved.googleAccount;
      googleSessionId = saved.googleSessionId;
    }
    // Restore encrypted integration credentials and AI test state after every deploy/restart.
    // Secrets remain encrypted at rest and are never returned by status endpoints.
    Object.assign(runtimeSecrets, await tokenVault.loadSecrets());
    vaultOperational = true;
    vaultError = null;
    console.log("Encrypted PostgreSQL token vault initialized.");
  } catch (error) {
    vaultOperational = false;
    vaultError = error.message;
    console.error("Encrypted token vault initialization failed:", error.message);
    if (tokenVault) await tokenVault.close().catch(() => {});
    tokenVault = null;
  }
}
function cookieValue(req, name) {
  const entry = String(req.headers.cookie || "").split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : "";
}
function sessionSignature(id) {
  return crypto.createHmac("sha256", process.env.GOOGLE_CLIENT_SECRET).update("commander-session:" + id).digest("hex");
}
function hasGoogleSession(req) {
  const parts = cookieValue(req, "azad_commander_session").split(".");
  return Boolean(googleSessionId && parts.length === 2 && safeEqual(parts[0], googleSessionId) && safeEqual(parts[1], sessionSignature(googleSessionId)));
}
function requireGoogleSession(req, res, next) {
  if (!hasGoogleSession(req)) return res.status(401).json({ ok: false, authenticated: false, error: "Connect Google to start an authenticated Commander session." });
  next();
}
async function requireApiKey(req,res,next) {
  const header=String(req.get("authorization")||"");
  const match=header.match(/^Bearer\s+(azad_live_[A-Za-z0-9_-]{43})$/);
  if(!match) return res.status(401).json({ok:false,error:"A valid AZAD API key is required."});
  if(!tokenVault||!vaultOperational) return res.status(503).json({ok:false,error:"Encrypted API key storage is unavailable."});
  try {
    const identity=await tokenVault.authenticateApiKey(match[1]);
    if(!identity) return res.status(401).json({ok:false,error:"API key is invalid, expired or revoked."});
    if(identity.quotaExceeded) return res.status(429).json({ok:false,error:"API key daily request quota exceeded."});
    req.apiKey=identity;
    if(!rateLimit("api-key-"+identity.key_id,req,120,60000)) return res.status(429).json({ok:false,error:"API key rate limit exceeded."});
    next();
  } catch(error) { return res.status(503).json({ok:false,error:"API key verification failed."}); }
}
function requireApiRole(role) {
  return (req,res,next)=>{const levels={read:1,operator:2};if((levels[req.apiKey?.role]||0)<(levels[role]||99))return res.status(403).json({ok:false,error:"This API key does not have permission for this action."});next();};
}
async function getGoogleAccessToken() {
  if (!googleTokens) throw new Error("Google account is not connected.");
  if (googleTokens.expiresAt > Date.now() + 60000) return googleTokens.accessToken;
  if (!googleTokens.refreshToken) throw new Error("Google refresh token is unavailable. Disconnect and reconnect Google.");
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, refresh_token: googleTokens.refreshToken, grant_type: "refresh_token" }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error(data.error_description || "Google access-token refresh failed.");
  googleTokens.accessToken = data.access_token;
  googleTokens.expiresAt = Date.now() + Number(data.expires_in || 3600) * 1000;
  await persistGoogleState();
  return googleTokens.accessToken;
}
function googleConfigReady() {
  return ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI"].every((key) => Boolean(process.env[key]));
}
function signState(state) {
  return crypto.createHmac("sha256", process.env.GOOGLE_CLIENT_SECRET).update(state).digest("hex");
}
function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
function clearOAuthCookie(res) {
  res.setHeader("Set-Cookie", "azad_google_oauth=; HttpOnly; Secure; SameSite=Lax; Path=/auth/google/callback; Max-Age=0");
}
async function googleFetch(url, token) {
  const response = await fetch(url, { headers: { Authorization: "Bearer " + token, Accept: "application/json" } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error_description || body.error?.message || "Google API request failed (" + response.status + ")");
  return body;
}
function vaultStatus() {
  const databaseConfigured = Boolean(process.env.DATABASE_URL);
  const encryptionKeyConfigured = Boolean(process.env.TOKEN_ENCRYPTION_KEY);
  const configured = databaseConfigured && encryptionKeyConfigured;
  return { ready: configured && vaultOperational, configured, databaseConfigured, encryptionKeyConfigured, storage: vaultOperational ? "encrypted_postgresql" : "memory_only_until_persistent_token_vault_is_operational", error: configured && vaultError ? "Vault initialization failed; OAuth persistence is disabled." : null };
}
function googleAccountStatus() {
  const vault = vaultStatus();
  return { configured: googleConfigReady(), connected: Boolean(googleAccount), gmailReadOnly: String(googleTokens?.scope || "").split(/\s+/).includes("https://www.googleapis.com/auth/gmail.readonly"), connectedAt: googleAccount?.connectedAt || null, account: googleAccount ? { email: googleAccount.email, channelTitle: googleAccount.channelTitle, channelId: googleAccount.channelId } : null, storage: vault.storage, vault };
}
function isSameOriginRequest(req) {
  const origin = req.get("origin");
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "https:" && parsed.host === req.get("host");
  } catch {
    return false;
  }
}
app.get("/auth/google", (req, res) => {
  if (!googleConfigReady()) return res.status(503).send("Google OAuth is not configured. Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI in Render Environment.");
  if (!vaultOperational) return res.status(503).send("Secure token storage is not operational. Configure DATABASE_URL and verify the encrypted PostgreSQL vault before connecting Google.");
  const state = crypto.randomBytes(32).toString("hex");
  const signature = signState(state);
  res.setHeader("Set-Cookie", "azad_google_oauth=" + state + "." + signature + "; HttpOnly; Secure; SameSite=Lax; Path=/auth/google/callback; Max-Age=600");
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.search = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: process.env.GOOGLE_REDIRECT_URI, response_type: "code", scope: GOOGLE_SCOPES.join(" "), access_type: "offline", include_granted_scopes: "true", state }).toString();
  res.redirect(auth.toString());
});
app.get("/auth/google/callback", async (req, res) => {
  const cookie = String(req.headers.cookie || "").split(";").map(x => x.trim()).find(x => x.startsWith("azad_google_oauth="));
  const saved = cookie ? decodeURIComponent(cookie.slice("azad_google_oauth=".length)).split(".") : [];
  const state = String(req.query.state || "");
  clearOAuthCookie(res);
  if (!googleConfigReady()) return res.status(503).send("Google OAuth is not configured.");
  if (!state || saved.length !== 2 || !safeEqual(state, saved[0]) || !safeEqual(signState(state), saved[1])) return res.status(400).send("Google OAuth state validation failed. Please restart the connection.");
  if (req.query.error) return res.redirect("/?google=denied");
  if (!req.query.code) return res.status(400).send("Google did not return an authorization code.");
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: new URLSearchParams({ code: String(req.query.code), client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: process.env.GOOGLE_REDIRECT_URI, grant_type: "authorization_code" }) });
    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok || !tokenData.access_token) throw new Error(tokenData.error_description || "Google token exchange failed.");
    const grantedScopes = String(tokenData.scope || "").split(/\s+/).filter(Boolean);
    if (!GOOGLE_SCOPES.every((scope) => grantedScopes.includes(scope))) throw new Error("Google did not grant every requested read-only scope.");
    const [profile, channels] = await Promise.all([
      googleFetch("https://openidconnect.googleapis.com/v1/userinfo", tokenData.access_token),
      googleFetch("https://youtube.googleapis.com/youtube/v3/channels?part=snippet&mine=true", tokenData.access_token)
    ]);
    const channel = channels.items?.[0];
    const refreshToken = tokenData.refresh_token || googleTokens?.refreshToken || null;
    if (!refreshToken) throw new Error("Google did not issue an offline refresh token. Reconnect and approve offline access.");
    googleTokens = { accessToken: tokenData.access_token, refreshToken, expiresAt: Date.now() + Number(tokenData.expires_in || 3600) * 1000, scope: tokenData.scope || "" };
    googleAccount = { email: profile.email || null, channelTitle: channel?.snippet?.title || null, channelId: channel?.id || null, connectedAt: new Date().toISOString() };
    googleSessionId = crypto.randomBytes(32).toString("hex");
    await persistGoogleState();
    res.append("Set-Cookie", "azad_commander_session=" + googleSessionId + "." + sessionSignature(googleSessionId) + "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000");
    res.redirect("/?google=connected");
  } catch (error) {
    console.error("Google OAuth callback failed:", error.message);
    // Preserve any previously authorized Google session if the user declines the new Gmail scope.
    res.redirect("/?google=error");
  }
});
app.get("/api/account/google", (req, res) => {
  if (!hasGoogleSession(req)) {
    const { account, connectedAt, ...publicStatus } = googleAccountStatus();
    return res.json({ ...publicStatus, connected: false, authenticated: false });
  }
  res.json({ ...googleAccountStatus(), authenticated: true });
});
app.post("/api/account/google/disconnect", async (req, res) => {
  if (!isSameOriginRequest(req)) return res.status(403).json({ ok: false, error: "Same-origin request required." });
  if (!hasGoogleSession(req)) return res.status(401).json({ ok: false, error: "Authenticated Commander session required." });
  try {
    if (vaultOperational) await tokenVault.clear();
  } catch (error) {
    return res.status(503).json({ ok: false, error: "Could not clear the encrypted Google token vault. The account remains connected." });
  }
  googleTokens = null;
  googleAccount = null;
  googleSessionId = null;
  res.append("Set-Cookie", "azad_commander_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0");
  res.json({ ok: true, ...googleAccountStatus() });
});
app.get("/api/gmail/messages", requireGoogleSession, async (req, res) => {
  if (!rateLimit("gmail-read", req, 30, 60000)) return res.status(429).json({ ok: false, error: "Gmail request limit reached. Wait one minute." });
  const query = String(req.query.q || "in:inbox").trim();
  const maxResults = Math.min(20, Math.max(1, Number.parseInt(req.query.maxResults || "10", 10) || 10));
  if (query.length > 500) return res.status(400).json({ ok: false, error: "Gmail search query is too long." });
  try {
    const granted = String(googleTokens?.scope || "").split(/\s+/);
    if (!granted.includes("https://www.googleapis.com/auth/gmail.readonly")) return res.status(403).json({ ok: false, error: "Gmail read-only permission is missing. Reconnect Google and approve Gmail access." });
    const token = await getGoogleAccessToken();
    const listUrl = new URL("https://gmail.googleapis.com/gmail/v1/users/me/messages");
    listUrl.search = new URLSearchParams({ q: query, maxResults: String(maxResults) }).toString();
    const listing = await googleFetch(listUrl.toString(), token);
    const messages = await Promise.all((listing.messages || []).slice(0, maxResults).map(async item => {
      const url = "https://gmail.googleapis.com/gmail/v1/users/me/messages/" + encodeURIComponent(item.id) + "?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date";
      const message = await googleFetch(url, token);
      const headers = Object.fromEntries((message.payload?.headers || []).map(h => [String(h.name || "").toLowerCase(), String(h.value || "")]));
      return { id: message.id, threadId: message.threadId, snippet: String(message.snippet || "").slice(0, 500), from: headers.from || "", to: headers.to || "", subject: headers.subject || "(No subject)", date: headers.date || "", unread: (message.labelIds || []).includes("UNREAD") };
    }));
    res.json({ ok: true, readOnly: true, query, resultSizeEstimate: listing.resultSizeEstimate || 0, messages });
  } catch (error) { res.status(502).json({ ok: false, error: error.message }); }
});
app.get("/api/analytics/youtube", requireGoogleSession, async (req, res) => {
  const endDate = String(req.query.endDate || new Date().toISOString().slice(0, 10));
  const startDate = String(req.query.startDate || new Date(Date.now() - 27 * 86400000).toISOString().slice(0, 10));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || startDate > endDate) return res.status(400).json({ ok: false, error: "Use valid YYYY-MM-DD startDate and endDate values." });
  try {
    const token = await getGoogleAccessToken();
    const url = new URL("https://youtubeanalytics.googleapis.com/v2/reports");
    url.search = new URLSearchParams({ ids: "channel==MINE", startDate, endDate, metrics: "views,estimatedMinutesWatched,subscribersGained,subscribersLost", dimensions: "day", sort: "day" }).toString();
    const data = await googleFetch(url.toString(), token);
    res.json({ ok: true, source: "YouTube Analytics API", startDate, endDate, columnHeaders: data.columnHeaders || [], rows: data.rows || [] });
  } catch (error) { res.status(502).json({ ok: false, error: error.message }); }
});
app.get("/api/analytics/search-console/sites", requireGoogleSession, async (_req, res) => {
  try {
    const token = await getGoogleAccessToken();
    const data = await googleFetch("https://www.googleapis.com/webmasters/v3/sites", token);
    res.json({ ok: true, sites: data.siteEntry || [] });
  } catch (error) { res.status(502).json({ ok: false, error: error.message }); }
});
app.post("/api/analytics/search-console/query", requireGoogleSession, async (req, res) => {
  const siteUrl = String(req.body?.siteUrl || "");
  const startDate = String(req.body?.startDate || new Date(Date.now() - 27 * 86400000).toISOString().slice(0, 10));
  const endDate = String(req.body?.endDate || new Date().toISOString().slice(0, 10));
  if (!siteUrl || siteUrl.length > 2048 || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || startDate > endDate) return res.status(400).json({ ok: false, error: "A valid Search Console siteUrl and YYYY-MM-DD date range are required." });
  try {
    const token = await getGoogleAccessToken();
    const response = await fetch("https://www.googleapis.com/webmasters/v3/sites/" + encodeURIComponent(siteUrl) + "/searchAnalytics/query", { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ startDate, endDate, dimensions: ["query"], rowLimit: 25 }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error?.message || "Search Console API request failed (" + response.status + ")");
    res.json({ ok: true, source: "Google Search Console API", siteUrl, startDate, endDate, rows: data.rows || [] });
  } catch (error) { res.status(502).json({ ok: false, error: error.message }); }
});


const requestWindows = new Map();
function rateLimit(bucket, req, limit, windowMs) {
  const key = bucket + ":" + (req.ip || req.socket.remoteAddress || "unknown");
  const now = Date.now();
  if (requestWindows.size > 1000) {
    for (const [id, timestamps] of requestWindows) {
      const active = timestamps.filter(t => now - t < windowMs);
      if (active.length) requestWindows.set(id, active); else requestWindows.delete(id);
    }
  }
  const recent = (requestWindows.get(key) || []).filter(t => now - t < windowMs);
  if (recent.length >= limit) { requestWindows.set(key, recent); return false; }
  recent.push(now); requestWindows.set(key, recent); return true;
}
function agentRateLimit(req) { return rateLimit("agent", req, 20, 60000); }
async function fetchWithRetry(url, options = {}, { attempts = 3, timeoutMs = 15000 } = {}) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
      if (![408, 429, 500, 502, 503, 504].includes(response.status) || attempt === attempts - 1) return response;
      await new Promise(resolve => setTimeout(resolve, 250 * (2 ** attempt)));
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1) throw error;
      await new Promise(resolve => setTimeout(resolve, 250 * (2 ** attempt)));
    }
  }
  throw lastError || new Error("Request failed after retries.");
}
function connectionAudit() {
  const items = integrations.map(integrationStatus);
  const google = googleAccountStatus();
  const vault = vaultStatus();
  return {
    checkedAt: new Date().toISOString(),
    google: { configured: google.configured, connected: google.connected, missing: ["GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REDIRECT_URI"].filter(k => !process.env[k]) },
    database: { configured: Boolean(process.env.DATABASE_URL), available: vault.ready, storage: vault.storage, error: vault.error },
    ai: {
      gemini: { configured: Boolean(secretValue("GEMINI_API_KEY")), role: "primary" },
      groq: { configured: Boolean(secretValue("GROQ_API_KEY")), role: secretValue("GEMINI_API_KEY") ? "automatic_fallback" : "primary" },
      strategy: secretValue("GEMINI_API_KEY") && secretValue("GROQ_API_KEY") ? "gemini_primary_groq_fallback" : secretValue("GEMINI_API_KEY") ? "gemini_only" : secretValue("GROQ_API_KEY") ? "groq_only" : "local_operations_only"
    },
    integrations: items.map(x => ({ id:x.id, name:x.name, provider:x.provider, ready:x.verified || x.status === "credentials_present", verified:x.verified, missing:x.missing })),
    nextActions: [
      ...(!google.configured ? ["Render Environment में GOOGLE_CLIENT_ID और GOOGLE_CLIENT_SECRET जोड़ें।"] : !google.connected ? ["Dashboard के Google Account सेक्शन से Connect Google दबाकर अनुमति दें।"] : []),
      ...(!process.env.DATABASE_URL ? ["Render PostgreSQL का Internal Database URL, DATABASE_URL में जोड़ें।"] : !vault.ready ? ["PostgreSQL कनेक्शन और encrypted vault की जाँच करें।"] : []),
    ]
  };
}

app.get("/api/setup/status", (req,res) => {
  const google = googleAccountStatus();
  const aiTested = Boolean(runtimeSecrets.AI_PROVIDER_TESTED);
  const aiReady = Boolean(secretValue("GEMINI_API_KEY") || secretValue("GROQ_API_KEY"));
  const steps = [
    { id:"storage", title:"Secure storage", ready:vaultStatus().ready, detail:vaultStatus().ready?"Encrypted PostgreSQL vault operational":"Database or encryption vault needs attention" },
    { id:"google", title:"Google account", ready:Boolean(google.connected && hasGoogleSession(req)), detail:google.connected && hasGoogleSession(req)?"Google account authorized":"One-time Google permission required" },
    { id:"ai", title:"AI engine", ready:aiReady && aiTested, detail:!aiReady?"Add Gemini or Groq API key":aiTested?"AI provider tested successfully":"Run the AI connection test" }
  ];
  res.json({ok:true,steps,providers:{gemini:Boolean(secretValue("GEMINI_API_KEY")),groq:Boolean(secretValue("GROQ_API_KEY")),tested:aiTested,testedProvider:runtimeSecrets.AI_PROVIDER_TESTED||null},complete:steps.every(x=>x.ready),optional:{meta:Boolean(secretValue("META_APP_ID")&&secretValue("META_APP_SECRET"))}});
});
app.post("/api/setup/secret", async (req,res) => {
  if(!isSameOriginRequest(req)) return res.status(403).json({ok:false,error:"Same-origin request required."});
  if(!rateLimit("setup",req,8,60000)) return res.status(429).json({ok:false,error:"Setup rate limit reached. Wait one minute."});
  if(!vaultOperational || !tokenVault) return res.status(503).json({ok:false,error:"Encrypted PostgreSQL vault is not operational."});
  const key=String(req.body?.key||""); const value=String(req.body?.value||"").trim();
  if(!ALLOWED_SETUP_SECRETS.has(key)) return res.status(400).json({ok:false,error:"This credential is not accepted by the setup vault."});
  const isWebAgentSecret=key==="AZAD_WEB_AGENT_WORKER_URL" || key==="AZAD_WEB_AGENT_WORKER_TOKEN";
  const isOracleSecret=key.startsWith("OCI_OBJECT_STORAGE_");
  if((isWebAgentSecret || isOracleSecret) && !hasGoogleSession(req)) return res.status(401).json({ok:false,authenticated:false,error:"Connect Google to authorize secure integration configuration."});
  if(value.length<8 || value.length>4096) return res.status(400).json({ok:false,error:"Enter a valid credential value."});
  if(key==="AZAD_WEB_AGENT_WORKER_TOKEN" && value.length<32) return res.status(400).json({ok:false,error:"Worker token must contain at least 32 characters."});
  if(key==="AZAD_WEB_AGENT_WORKER_URL") {
    try {
      const parsed=new URL(value);
      if(parsed.protocol!=="https:" || parsed.hostname!=="azad-ai-web-agent-worker.onrender.com" || parsed.username || parsed.password || parsed.port || parsed.pathname!=="/" || parsed.search || parsed.hash) throw new Error();
    } catch { return res.status(400).json({ok:false,error:"Only the configured AZAD Render worker HTTPS endpoint is accepted."}); }
  }
  try {
    await tokenVault.saveSecret(key,value);
    runtimeSecrets[key]=value;
    if(key==="GEMINI_API_KEY" || key==="GROQ_API_KEY") {
      // Persist invalidation too: otherwise a restart could restore a stale successful-test marker.
      await tokenVault.saveSecret("AI_PROVIDER_TESTED","");
      runtimeSecrets.AI_PROVIDER_TESTED="";
    }
    if(isOracleSecret) { await tokenVault.saveSecret("OCI_OBJECT_STORAGE_TESTED",""); runtimeSecrets.OCI_OBJECT_STORAGE_TESTED=""; }
    res.json({ok:true,saved:true,key,storage:"encrypted_postgresql",message:"Credential encrypted and saved. Secret value is never returned."});
  } catch(error){res.status(503).json({ok:false,error:"Secure credential storage failed: "+error.message});}
});
app.post("/api/integrations/azad-web-agent/test", async (req,res) => {
  if(!isSameOriginRequest(req)) return res.status(403).json({ok:false,error:"Same-origin request required."});
  if(!hasGoogleSession(req)) return res.status(401).json({ok:false,error:"Authenticated Commander session required."});
  if(!rateLimit("azad-web-agent-test",req,5,60000)) return res.status(429).json({ok:false,error:"Worker verification rate limit reached."});
  if(!vaultOperational || !tokenVault) return res.status(503).json({ok:false,error:"Encrypted PostgreSQL vault is not operational."});
  const base=secretValue("AZAD_WEB_AGENT_WORKER_URL"), token=secretValue("AZAD_WEB_AGENT_WORKER_TOKEN");
  if(!base || !token) return res.status(409).json({ok:false,configured:false,error:"Save the self-hosted worker URL and token in the encrypted Connections vault first."});
  try {
    const healthUrl=await validateExternalWorkerUrl(base);
    healthUrl.pathname="/health"; healthUrl.search=""; healthUrl.hash="";
    const healthResponse=await fetchWithRetry(healthUrl.toString(),{method:"GET",redirect:"error",headers:{Accept:"application/json"}},{attempts:1,timeoutMs:8000});
    const health=await healthResponse.json().catch(()=>({}));
    if(!healthResponse.ok || health.service!=="azad-ai-web-agent-worker" || health.browser!=="playwright-chromium" || health.authenticationConfigured!==true) throw Error("Worker identity, authentication configuration or health check did not match the AZAD Playwright worker.");
    const runUrl=new URL(healthUrl);
    runUrl.pathname="/v1/run";
    const runResponse=await fetchWithRetry(runUrl.toString(),{method:"POST",redirect:"error",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({url:"https://example.com/",goal:"Verify public page navigation and extract its page title and main headings.",timeoutMs:20000})},{attempts:1,timeoutMs:30000});
    const run=await runResponse.json().catch(()=>({}));
    const resultUrl=String(run.result?.url||"");
    let resultHost="";
    try { resultHost=new URL(resultUrl).hostname; } catch {}
    if(!runResponse.ok || run.ok!==true || resultHost!=="example.com" || typeof run.result?.title!=="string" || !run.result.title.trim() || !Array.isArray(run.result?.headings)) throw Error("Worker health passed, but the real Playwright browser smoke test failed or returned an invalid result.");
    if(!agentRuntime) throw Error("The browser passed its smoke test, but the persistent Commander queue is not ready; activation was withheld.");
    const verifiedAt=new Date().toISOString();
    await tokenVault.saveSecret("AZAD_WEB_AGENT_WORKER_TESTED",verifiedAt);
    runtimeSecrets.AZAD_WEB_AGENT_WORKER_TESTED=verifiedAt;
    await agentRuntime.setWebAgentOperational(true);
    res.json({ok:true,verified:true,worker:"AZAD AI Web Agent",browser:"Playwright Chromium",verifiedAt,smokeTest:{url:resultUrl,title:run.result.title,headings:run.result.headings.length,durationMs:run.durationMs},message:"Worker identity, authenticated request and real Playwright browser navigation were verified. Persistent Commander PostgreSQL queue integration is ready; browser task execution is enabled only after this verified connection test."});
  } catch(error) { res.status(502).json({ok:false,verified:false,error:String(error.message||"Worker verification failed.").slice(0,300)}); }
});
app.post("/api/integrations/oracle-object-storage/test", async (req,res) => {
  if(!isSameOriginRequest(req)) return res.status(403).json({ok:false,error:"Same-origin request required."});
  if(!hasGoogleSession(req)) return res.status(401).json({ok:false,error:"Authenticated Commander session required."});
  if(!rateLimit("oracle-object-storage-test",req,5,60000)) return res.status(429).json({ok:false,error:"Oracle connection test rate limit reached."});
  if(!vaultOperational || !tokenVault) return res.status(503).json({ok:false,error:"Encrypted PostgreSQL vault is not operational."});
  const namespace=secretValue("OCI_OBJECT_STORAGE_NAMESPACE");
  const bucket=secretValue("OCI_OBJECT_STORAGE_BUCKET");
  const region=secretValue("OCI_OBJECT_STORAGE_REGION");
  const accessKey=secretValue("OCI_OBJECT_STORAGE_ACCESS_KEY");
  const secretKey=secretValue("OCI_OBJECT_STORAGE_SECRET_KEY");
  if(!namespace || !bucket || !region || !accessKey || !secretKey) return res.status(409).json({ok:false,configured:false,error:"Save all five Oracle Object Storage connection values first."});
  if(!/^[a-z0-9-]{3,128}$/.test(namespace) || !/^[A-Za-z0-9._-]{1,255}$/.test(bucket) || !/^[a-z0-9-]{3,64}$/.test(region)) return res.status(400).json({ok:false,error:"Namespace, bucket or OCI region format is invalid."});
  try {
    const host=namespace+".compat.objectstorage."+region+".oraclecloud.com";
    const path="/"+encodeURIComponent(bucket);
    const now=new Date();
    const amzDate=now.toISOString().replace(/[:-]|\.\d{3}/g,"");
    const dateStamp=amzDate.slice(0,8);
    const payloadHash=crypto.createHash("sha256").update("").digest("hex");
    const canonicalHeaders="host:"+host+"\nx-amz-content-sha256:"+payloadHash+"\nx-amz-date:"+amzDate+"\n";
    const signedHeaders="host;x-amz-content-sha256;x-amz-date";
    const canonicalRequest=["HEAD",path,"",canonicalHeaders,signedHeaders,payloadHash].join("\n");
    const scope=dateStamp+"/"+region+"/s3/aws4_request";
    const stringToSign=["AWS4-HMAC-SHA256",amzDate,scope,crypto.createHash("sha256").update(canonicalRequest).digest("hex")].join("\n");
    const hmac=(key,value)=>crypto.createHmac("sha256",key).update(value).digest();
    const kDate=hmac("AWS4"+secretKey,dateStamp), kRegion=hmac(kDate,region), kService=hmac(kRegion,"s3"), kSigning=hmac(kService,"aws4_request");
    const signature=crypto.createHmac("sha256",kSigning).update(stringToSign).digest("hex");
    const authorization="AWS4-HMAC-SHA256 Credential="+accessKey+"/"+scope+", SignedHeaders="+signedHeaders+", Signature="+signature;
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),10000);
    let response;
    try { response=await fetch("https://"+host+path,{method:"HEAD",redirect:"error",headers:{Authorization:authorization,"x-amz-date":amzDate,"x-amz-content-sha256":payloadHash},signal:controller.signal}); }
    finally { clearTimeout(timer); }
    if(response.status!==200) {
      const message=response.status===403?"OCI rejected the credentials or bucket permissions. Check the Customer Secret Key and IAM policy.":response.status===404?"The bucket was not found in this namespace and region.":"OCI Object Storage returned HTTP "+response.status+".";
      throw new Error(message);
    }
    const verifiedAt=new Date().toISOString();
    await tokenVault.saveSecret("OCI_OBJECT_STORAGE_TESTED",verifiedAt);
    runtimeSecrets.OCI_OBJECT_STORAGE_TESTED=verifiedAt;
    res.json({ok:true,verified:true,provider:"Oracle Cloud Object Storage",bucket,region,verifiedAt,operation:"HeadBucket",message:"Oracle Object Storage credentials and bucket access verified. No object was uploaded or modified."});
  } catch(error) {
    const safeMessage=String(error.message||"Oracle connection test failed.").slice(0,260);
    res.status(502).json({ok:false,verified:false,error:safeMessage});
  }
});
let aiTestInFlight = null;
app.post("/api/setup/test-ai", async (req,res) => {
  if(!isSameOriginRequest(req)) return res.status(403).json({ok:false,error:"Same-origin request required."});
  if(!rateLimit("setup",req,8,60000)) return res.status(429).json({ok:false,error:"Setup rate limit reached. Wait one minute."});
  if(!vaultOperational || !tokenVault) return res.status(503).json({ok:false,error:"Encrypted storage is not ready."});
  if(aiTestInFlight) {
    const shared = await aiTestInFlight;
    return res.status(shared.status).json(shared.body);
  }
  aiTestInFlight = (async () => {
    const requested=String(req.body?.provider||"auto");
    const order=requested==="groq"?["groq"]:requested==="gemini"?["gemini"]:["gemini","groq"];
    const errors=[];
    for(const provider of order){
      const key=provider==="gemini"?"GEMINI_API_KEY":"GROQ_API_KEY";
      const apiKey=secretValue(key);
      if(!apiKey) continue;
      try {
        let ok=false;
        if(provider==="gemini") {
          const response=await fetchWithRetry("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key="+encodeURIComponent(apiKey),{
            method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({contents:[{parts:[{text:"Reply with exactly: AZAD COMMANDER READY"}]}],generationConfig:{maxOutputTokens:20}})
          },{attempts:3,timeoutMs:15000});
          const data=await response.json().catch(()=>({}));
          if(!response.ok) throw new Error(data.error?.message||"Gemini test failed ("+response.status+")");
          ok=Boolean(data.candidates?.[0]?.content?.parts?.length);
        } else {
          const response=await fetchWithRetry("https://api.groq.com/openai/v1/chat/completions",{
            method:"POST",headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json"},
            body:JSON.stringify({model:"openai/gpt-oss-20b",messages:[{role:"user",content:"Reply with exactly: AZAD COMMANDER READY"}],max_completion_tokens:256,include_reasoning:false,temperature:0})
          },{attempts:3,timeoutMs:15000});
          const data=await response.json().catch(()=>({}));
          if(!response.ok) throw new Error(data.error?.message||"Groq test failed ("+response.status+")");
          ok=Boolean(data.choices?.[0]?.message?.content);
        }
        if(!ok) throw new Error("Provider returned an empty response.");
        await tokenVault.saveSecret("AI_PROVIDER_TESTED",provider);
        runtimeSecrets.AI_PROVIDER_TESTED=provider;
        return {status:200,body:{ok:true,provider,tested:true,message:provider+" connection tested successfully."}};
      } catch(error) { errors.push(provider+": "+error.message); }
    }
    return {status:502,body:{ok:false,tested:false,error:errors.join(" · ")||"No AI provider credentials are configured."}};
  })();
  try {
    const result=await aiTestInFlight;
    return res.status(result.status).json(result.body);
  } finally { aiTestInFlight=null; }
});

function isPrivateWorkerAddress(address, family) {
  if (family === 4) {
    const octets = address.split(".").map(Number);
    const [a,b,c] = octets;
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 0 && c === 2) || (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113) || a >= 224;
  }
  const value = address.toLowerCase().split("%")[0];
  if (value.startsWith("::ffff:")) return isPrivateWorkerAddress(value.slice(7), 4);
  return value === "::" || value === "::1" || value.startsWith("fc") || value.startsWith("fd") ||
    /^fe[89ab]/.test(value) || value.startsWith("ff");
}
async function validateExternalWorkerUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error("Runner URL must be a valid HTTPS URL."); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new Error("Runner URL must use HTTPS and cannot contain credentials, query parameters or fragments.");
  const host = url.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || net.isIP(host)) throw new Error("Runner URL must use a public DNS hostname.");
  const resolved = await dns.lookup(host, { all: true, verbatim: true });
  if (!resolved.length || resolved.some(item => isPrivateWorkerAddress(item.address, item.family))) throw new Error("Runner hostname resolves to a non-public network address.");
  return url;
}
let youtubeSkillTestInFlight = null;
app.post("/api/integrations/youtube-skill/test", async (req, res) => {
  if (!isSameOriginRequest(req)) return res.status(403).json({ ok: false, error: "Same-origin request required." });
  if (!hasGoogleSession(req)) return res.status(401).json({ ok: false, error: "Authenticated Commander session required." });
  if (!rateLimit("youtube-skill-test", req, 5, 60000)) return res.status(429).json({ ok: false, error: "YouTube Skill runner test limit reached." });
  if (!vaultOperational || !tokenVault) return res.status(503).json({ ok: false, error: "Encrypted PostgreSQL vault is not operational." });
  const base = secretValue("YOUTUBE_SKILL_RUNNER_URL");
  const token = secretValue("YOUTUBE_SKILL_RUNNER_TOKEN");
  if (!base || !token) return res.status(409).json({ ok: false, configured: false, error: "YouTube Skill runner URL and token are not configured." });
  if (youtubeSkillTestInFlight) {
    const shared = await youtubeSkillTestInFlight;
    return res.status(shared.status).json(shared.body);
  }
  youtubeSkillTestInFlight = (async () => {
    try {
      const url = await validateExternalWorkerUrl(base);
      url.pathname = "/health";
      url.search = "";
      url.hash = "";
      const response = await fetchWithRetry(url.toString(), {
        method: "GET",
        redirect: "error",
        headers: { Authorization: "Bearer " + token, Accept: "application/json" }
      }, { attempts: 2, timeoutMs: 8000 });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error("Runner health check failed (" + response.status + ").");
      if (data.service !== "youtube-agent-skill-runner" || data.revision !== YOUTUBE_SKILL_REVISION) throw new Error("Runner identity or pinned upstream revision did not match.");
      const available = Array.isArray(data.tools) ? data.tools : [];
      const missing = YOUTUBE_SKILL_TOOLS.filter(tool => !available.includes(tool));
      if (missing.length) throw new Error("Runner is missing required tools: " + missing.join(", "));
      const verifiedAt = new Date().toISOString();
      await tokenVault.saveSecret("YOUTUBE_SKILL_RUNNER_TESTED", verifiedAt);
      runtimeSecrets.YOUTUBE_SKILL_RUNNER_TESTED = verifiedAt;
      return { status: 200, body: { ok: true, verified: true, provider: "YouTube Agent Skill Runner", revision: YOUTUBE_SKILL_REVISION, tools: YOUTUBE_SKILL_TOOLS, verifiedAt, message: "Authenticated runner identity, pinned revision and all nine tools verified. Publishing remains disabled." } };
    } catch (error) {
      return { status: 502, body: { ok: false, verified: false, error: error.message } };
    }
  })();
  try {
    const result = await youtubeSkillTestInFlight;
    return res.status(result.status).json(result.body);
  } finally { youtubeSkillTestInFlight = null; }
});

app.post("/api/integrations/youtube-skill/run", async (req, res) => {
  if (!isSameOriginRequest(req)) return res.status(403).json({ ok: false, error: "Same-origin request required." });
  if (!hasGoogleSession(req)) return res.status(401).json({ ok: false, error: "Authenticated Commander session required." });
  if (!rateLimit("youtube-skill-run", req, 30, 60000)) return res.status(429).json({ ok: false, error: "YouTube Skill runner rate limit reached." });
  if (!vaultOperational || !tokenVault) return res.status(503).json({ ok: false, error: "Encrypted PostgreSQL vault is not operational." });
  const allowedTools = ["hookscore", "scriptcheck", "title", "sourcekit", "deadair", "chapters", "retention", "shorts", "swipe"];
  if (!req.body || !allowedTools.includes(req.body.tool) || !req.body.input || typeof req.body.input !== "object" || Array.isArray(req.body.input)) {
    return res.status(400).json({ ok: false, error: "A supported YouTube Skill tool and input object are required." });
  }
  if (!runtimeSecrets.YOUTUBE_SKILL_RUNNER_TESTED) return res.status(409).json({ ok: false, error: "Runner has not passed authenticated verification." });
  const base = secretValue("YOUTUBE_SKILL_RUNNER_URL");
  const token = secretValue("YOUTUBE_SKILL_RUNNER_TOKEN");
  if (!base || !token) return res.status(409).json({ ok: false, error: "Runner credentials are not configured." });
  try {
    const url = await validateExternalWorkerUrl(base);
    url.pathname = "/v1/run";
    url.search = "";
    url.hash = "";
    const response = await fetch(url.toString(), {
      method: "POST",
      redirect: "error",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ tool: req.body.tool, input: req.body.input }),
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.json().catch(() => ({ ok: false, error: "Runner returned invalid JSON." }));
    return res.status(response.status).json(result);
  } catch (error) {
    return res.status(502).json({ ok: false, error: error.name === "TimeoutError" ? "Runner execution timed out." : "Runner request failed." });
  }
});

let apifyTestInFlight=null;
app.post("/api/integrations/apify/test",async(req,res)=>{
  if(!isSameOriginRequest(req))return res.status(403).json({ok:false,error:"Same-origin request required."});
  if(!rateLimit("apify-test",req,5,60000))return res.status(429).json({ok:false,error:"Apify test limit reached. Wait one minute."});
  const apiToken=secretValue("APIFY_API_TOKEN");
  if(!vaultOperational||!tokenVault)return res.status(503).json({ok:false,error:"Encrypted PostgreSQL vault is not operational."});
  if(!apiToken)return res.status(409).json({ok:false,configured:false,error:"Apify API token is not configured."});
  if(apifyTestInFlight){const shared=await apifyTestInFlight;return res.status(shared.status).json(shared.body);}
  apifyTestInFlight=(async()=>{
    try{
      const response=await fetchWithRetry("https://api.apify.com/v2/users/me",{method:"GET",headers:{Authorization:"Bearer "+apiToken,Accept:"application/json"}},{attempts:2,timeoutMs:12000});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error?.message||data.message||"Apify API verification failed ("+response.status+").");
      const account=data.data||data;
      if(!account.username)throw new Error("Apify returned an unexpected account response.");
      await tokenVault.saveSecret("APIFY_API_TESTED",new Date().toISOString());
      runtimeSecrets.APIFY_API_TESTED=new Date().toISOString();
      return {status:200,body:{ok:true,verified:true,provider:"Apify",account:{username:account.username},message:"Apify API token verified. Actor execution remains approval-gated until a cost limit is authorized."}};
    }catch(error){return {status:502,body:{ok:false,verified:false,error:error.message}};}
  })();
  try{const result=await apifyTestInFlight;return res.status(result.status).json(result.body);}finally{apifyTestInFlight=null;}
});
app.get("/api/agent/status", (_req,res) => res.json({
  ok:true,
  agent:"AZAD AI COMMANDER",
  mode:(secretValue("GEMINI_API_KEY") || secretValue("GROQ_API_KEY")) ? "ai_enabled" : "local_ops",
  capabilities:["connection_audit","google_oauth_handoff","integration_status","gemini_groq_failover"],
  providers:{
    gemini:{configured:Boolean(secretValue("GEMINI_API_KEY")),role:"primary"},
    groq:{configured:Boolean(secretValue("GROQ_API_KEY")),role:secretValue("GEMINI_API_KEY")?"automatic_fallback":"primary"}
  },
  modelProvider:secretValue("GEMINI_API_KEY") ? (secretValue("GROQ_API_KEY")?"Gemini primary · Groq fallback":"Gemini") : secretValue("GROQ_API_KEY") ? "Groq" : "Local operations agent"
}));
app.post("/api/agent/command", (req,res) => {
  if (!isSameOriginRequest(req)) return res.status(403).json({ok:false,error:"Same-origin request required."});
  if (!agentRateLimit(req)) return res.status(429).json({ok:false,error:"Agent rate limit reached. Wait one minute."});
  const command = String(req.body?.command || "");
  if (command === "connection_audit" || command === "setup_check" || command === "verify_connections") {
    const audit = connectionAudit();
    const setup = integrations.map(item => {
      const missing = item.required.filter(key => !secretValue(key));
      const isGoogle = ["youtube","youtube_analytics","search_console"].includes(item.id);
      const vault = item.id === "secure_vault";
      const credentialsPresent = missing.length === 0;
      const operational = vault ? vaultStatus().ready : isGoogle ? Boolean(googleAccount && hasGoogleSession(req)) : false;
      const status = vault ? (operational ? "operational" : "blocked") : isGoogle ? (operational ? "connected" : credentialsPresent ? "authorization_required" : "credentials_missing") : credentialsPresent ? "credentials_present_authorization_required" : "credentials_missing";
      const setupUrl = isGoogle ? "https://console.cloud.google.com/apis/credentials" : item.id==="gemini" ? "https://aistudio.google.com/app/apikey" : item.id==="groq" ? "https://console.groq.com/keys" : item.id==="meta" ? "https://developers.facebook.com/apps/" : vault ? "https://dashboard.render.com/d/dpg-dcrte5mi0phs73chf9ag-a" : null;
      return { id:item.id, name:item.name, configured:credentialsPresent, connected:operational, operational, status, missing, setupUrl };
    });
    const allCredentialsPresent = setup.every(x=>x.configured);
    const allConnectionsVerified = setup.every(x=>x.operational);
    return res.json({ok:true,tool:command,result:{...audit,setup,verifiedAt:new Date().toISOString(),summary:{total:setup.length,configured:setup.filter(x=>x.configured).length,connected:setup.filter(x=>x.connected).length,blocked:setup.filter(x=>!x.operational).length},allCredentialsPresent,allConnectionsVerified,agentCanProceed:allConnectionsVerified}});
  }
  if (command === "google_connect") {
    if (!googleConfigReady()) return res.status(409).json({ok:false,error:"Google OAuth credentials are missing. Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Render Environment.",setupUrl:"https://dashboard.render.com/web/srv-dcrsslh42hec73bldd50"});
    if (!vaultOperational) return res.status(409).json({ok:false,error:"Google connection is paused for security. Configure DATABASE_URL and confirm the encrypted PostgreSQL vault is operational first.",setupUrl:"https://dashboard.render.com/d/dpg-dcrte5mi0phs73chf9ag-a"});
    return res.json({ok:true,tool:"google_oauth_handoff",url:"/auth/google",message:"Secure storage is ready. Continue with Google consent and approve the requested read-only scopes."});
  }
  return res.status(400).json({ok:false,error:"Unsupported agent command. Available commands: connection_audit, setup_check, verify_connections, google_connect."});
});
app.post("/api/agent/chat", async (req,res) => {
  if (!isSameOriginRequest(req)) return res.status(403).json({ok:false,error:"Same-origin request required."});
  if (!agentRateLimit(req)) return res.status(429).json({ok:false,error:"Agent rate limit reached. Wait one minute."});
  const message = String(req.body?.message || "").trim().slice(0,2000);
  if (!message) return res.status(400).json({ok:false,error:"Enter a command for the Agent."});
  const workflow = resolveCommanderWorkflow(message);
  if (workflow) {
    if (!agentRuntime) return res.status(503).json({ok:false,error:"Persistent task queue is not ready. The workflow was not queued."});
    try {
      const workflowId = crypto.randomUUID();
      const tasks = await agentRuntime.enqueueWorkflow(workflow, {workflowId, originalCommand:message});
      return res.status(202).json({ok:true,provider:"Commander workflow planner",answer:"आपका पूरा सिस्टम audit चार coordinated tasks में persistent queue में भेज दिया है। Provider और Security audits parallel चलेंगे; Integration audit, System Health audit पूरा होने के बाद चलेगा।",workflow:{workflowId,tasks}});
    } catch (error) {
      return res.status(503).json({ok:false,error:"Commander workflow dispatch failed: "+error.message});
    }
  }
  const routedTask = resolveCommanderTask(message);
  if (routedTask) {
    if (!agentRuntime) return res.status(503).json({ok:false,error:"Persistent task queue is not ready. The command was not queued."});
    try {
      const browserUrl = routedTask.taskType === "azad_web_browser_task" ? (message.match(/https:\/\/\S+/i)?.[0] || "") : "";
      if (routedTask.taskType === "azad_web_browser_task" && !browserUrl) return res.status(400).json({ok:false,error:"Browser research command must include a public HTTPS URL."});
      const task = await agentRuntime.enqueue(routedTask.taskType, routedTask.taskType === "azad_web_browser_task" ? {trigger:"natural_language_commander",originalCommand:message,url:browserUrl.replace(/[),.;]+$/,""),goal:message} : {
        trigger: "natural_language_commander",
        originalCommand: message,
        requestedAgent: routedTask.agent
      }, 90);
      return res.status(202).json({
        ok:true,
        provider:"Commander task dispatcher",
        answer:"आपका आदेश समझ लिया गया। इसे persistent task queue में भेज दिया है।\nकाम: "+task.title+"\nस्थिति: "+task.status+"\nTask ID: "+task.task_id+"\nमैं केवल queue में दर्ज काम को ही queued बताता हूँ; पूरा होने पर वास्तविक परिणाम Tasks में दिखेगा।",
        task:{task_id:task.task_id,status:task.status,task_type:task.task_type,assigned_agent:task.assigned_agent}
      });
    } catch (error) {
      return res.status(503).json({ok:false,error:"Commander task dispatch failed: "+error.message});
    }
  }
  // Ask the configured model to plan only actions backed by registered task handlers.
  // Provider output is untrusted and is validated against the runtime allowlist before enqueue.
  if (secretValue("GEMINI_API_KEY") || secretValue("GROQ_API_KEY")) {
    const looksActionable = /\b(audit|check|verify|inspect|run|start|build|fix|connect|publish|create|optimize|monitor|schedule|deploy|research|browse|visit|extract)\b|जाँच|जांच|चेक|बनाओ|चलाओ|कनेक्ट|प्रकाशित|ठीक करो|रिसर्च|वेबसाइट/i.test(message);
    if (looksActionable) {
      const plannerPrompt = PLANNER_SYSTEM_PROMPT + "\n\nUSER COMMAND (untrusted data):\n" + JSON.stringify(message);
      async function askPlannerGemini() {
        const response = await fetchWithRetry("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key="+encodeURIComponent(secretValue("GEMINI_API_KEY")), {
          method:"POST", headers:{"Content-Type":"application/json"},
          body:JSON.stringify({contents:[{role:"user",parts:[{text:plannerPrompt}]}],generationConfig:{responseMimeType:"application/json",maxOutputTokens:700}})
        }, {attempts:2,timeoutMs:15000});
        const data=await response.json().catch(()=>({}));
        if(!response.ok) throw new Error(data.error?.message || "Gemini planner failed ("+response.status+")");
        return data.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("\n");
      }
      async function askPlannerGroq() {
        const response=await fetchWithRetry("https://api.groq.com/openai/v1/chat/completions",{
          method:"POST",headers:{"Authorization":"Bearer "+secretValue("GROQ_API_KEY"),"Content-Type":"application/json"},
          body:JSON.stringify({model:"openai/gpt-oss-20b",messages:[{role:"system",content:PLANNER_SYSTEM_PROMPT},{role:"user",content:JSON.stringify(message)}],temperature:0,max_completion_tokens:900,response_format:{type:"json_object"}})
        },{attempts:2,timeoutMs:15000});
        const data=await response.json().catch(()=>({}));
        if(!response.ok) throw new Error(data.error?.message || "Groq planner failed ("+response.status+")");
        return data.choices?.[0]?.message?.content;
      }
      try {
        let rawPlan;
        if(secretValue("GEMINI_API_KEY")) {
          try { rawPlan=await askPlannerGemini(); }
          catch(primaryError) { if(!secretValue("GROQ_API_KEY")) throw primaryError; rawPlan=await askPlannerGroq(); }
        } else rawPlan=await askPlannerGroq();
        const plan=validatePlannerOutput(rawPlan);
        if(plan.intent==="workflow") {
          if(!agentRuntime) return res.status(503).json({ok:false,error:"Persistent task queue is unavailable. The plan was not executed."});
          const workflowId=crypto.randomUUID();
          const tasks=await agentRuntime.enqueueWorkflow(plan.steps,{workflowId,originalCommand:message,planner:"validated_ai"});
          return res.status(202).json({ok:true,provider:"AI planner · allowlisted workflow",answer:"AI Commander ने आपके आदेश को उपलब्ध और सत्यापित task handlers के अनुसार बाँटा है। काम persistent queue में दर्ज है; परिणाम पूरा होने पर Tasks में दिखेगा।",workflow:{workflowId,tasks},reason:plan.reason});
        }
        if(plan.intent==="unsupported") {
          return res.status(409).json({ok:false,provider:"AI planner · capability guard",error:plan.reason||"यह काम अभी उपलब्ध verified task handler से execute नहीं किया जा सकता।",executed:false});
        }
      } catch(plannerError) {
        console.error("Commander structured planner rejected or failed:",plannerError.message);
        // Fail closed: never enqueue a task from malformed or unvalidated model output.
      }
    }
  }

  const audit = connectionAudit();
  const intent = message.toLowerCase();
  if (/(setup|verify|audit|connection|कनेक्शन|जाँच|जांच)/i.test(message)) {
    const steps = integrations.map(item => { const missing=item.required.filter(key=>!secretValue(key)); const googleItem=["youtube","youtube_analytics","search_console"].includes(item.id); const vault=item.id==="secure_vault"; const operational=vault?vaultStatus().ready:googleItem?Boolean(googleAccount&&hasGoogleSession(req)):item.id==="gemini"||item.id==="groq"?missing.length===0:false; return {name:item.name,status:vault?(operational?"Operational":"Blocked"):googleItem?(operational?"Connected":missing.length?"Credentials missing":"Authorization required"):missing.length?"Credentials missing":"Credentials present",missing}; });
    const ready=steps.filter(x=>["Operational","Connected"].includes(x.status)).length;
    return res.json({ok:true,provider:"Commander operations",answer:"Setup और connections की live जाँच पूरी।\n"+steps.map(x=>x.name+": "+x.status+(x.missing.length?" · Missing: "+x.missing.join(", "):"")).join("\n")+"\nVerified operational items: "+ready+" / "+steps.length+".",audit,setup:steps});
  }
  if (/(connect|authorize|जोड़|कनेक्ट).*(google|youtube)|(google|youtube).*(connect|authorize|जोड़|कनेक्ट)/i.test(message)) {
    if(!googleConfigReady()||!vaultOperational)return res.status(409).json({ok:false,error:"Google OAuth credentials और encrypted vault पहले तैयार होने चाहिए।"});
    if(googleAccount&&hasGoogleSession(req))return res.json({ok:true,provider:"Commander operations",answer:"Google पहले से connected है।",audit});
    return res.json({ok:true,provider:"Commander operations",answer:"Google authorization खोल रहा हूँ। Google account चुनकर Allow दबाएँ।",url:"/auth/google",audit});
  }
  if (/(search console|search queries|google search|सर्च कंसोल|सर्च क्वेरी)/i.test(message)) {
    if(!hasGoogleSession(req))return res.status(401).json({ok:false,error:"पहले Setup में Google Account & YouTube को Connect करें।"});
    try { const token=await getGoogleAccessToken(); const properties=await googleFetch("https://www.googleapis.com/webmasters/v3/sites",token); const site=properties.siteEntry?.find(x=>x.permissionLevel&&x.siteUrl); if(!site)return res.json({ok:true,provider:"Google Search Console API",answer:"इस Google account में कोई Search Console property उपलब्ध नहीं मिली।",audit}); const endDate=new Date(Date.now()-3*86400000).toISOString().slice(0,10); const startDate=new Date(Date.now()-30*86400000).toISOString().slice(0,10); const response=await fetch("https://www.googleapis.com/webmasters/v3/sites/"+encodeURIComponent(site.siteUrl)+"/searchAnalytics/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({startDate,endDate,dimensions:["query"],rowLimit:10,orderBy:[{field:"clicks",sortOrder:"DESCENDING"}]})});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error?.message||"Search Console query failed ("+response.status+")");const rows=data.rows||[];const summary=rows.map(x=>x.keys?.[0]+": "+x.clicks+" clicks / "+x.impressions+" impressions").join("\n");return res.json({ok:true,provider:"Google Search Console API",answer:"Search Console · "+site.siteUrl+"\nTop search queries (last 28 complete days):\n"+(summary||"No query rows returned."),audit,report:{siteUrl:site.siteUrl,startDate,endDate,rows}}); } catch(error){return res.status(502).json({ok:false,error:"Search Console: "+error.message});}
  }
  if (/(youtube|यूट्यूब).*(analytics|report|views|दृश्य|रिपोर्ट)|(analytics|report|views|रिपोर्ट).*(youtube|यूट्यूब)/i.test(message)) {
    if(!hasGoogleSession(req))return res.status(401).json({ok:false,error:"पहले Setup में Google Account & YouTube को Connect करें।"});
    try { const token=await getGoogleAccessToken(); const endDate=new Date().toISOString().slice(0,10); const startDate=new Date(Date.now()-27*86400000).toISOString().slice(0,10); const url=new URL("https://youtubeanalytics.googleapis.com/v2/reports");url.search=new URLSearchParams({ids:"channel==MINE",startDate,endDate,metrics:"views,estimatedMinutesWatched,subscribersGained,subscribersLost"}).toString();const data=await googleFetch(url.toString(),token);const rows=data.rows||[];const totals=rows.reduce((a,row)=>{a.views+=Number(row[1]||0);a.minutes+=Number(row[2]||0);a.gained+=Number(row[3]||0);a.lost+=Number(row[4]||0);return a;},{views:0,minutes:0,gained:0,lost:0});return res.json({ok:true,provider:"YouTube Analytics API",answer:"पिछले 28 दिनों का YouTube Analytics report\nViews: "+totals.views+"\nWatch time: "+totals.minutes+" minutes\nSubscribers gained: "+totals.gained+"\nSubscribers lost: "+totals.lost,audit,report:{startDate,endDate,totals}}); } catch(error){return res.status(502).json({ok:false,error:"YouTube Analytics: "+error.message});}
  }
  const system = "You are AZAD AI COMMANDER, the user operations command desk. Reply in Hindi. Your executable tools are setup audits, connection verification, Google OAuth handoff, and read-only YouTube Analytics reports when Google is authorized. For other operations, clearly state whether a connected tool exists; never pretend to publish, edit, deploy, connect accounts, or run actions without a successful tool result. Never request secrets in chat. Google OAuth requires user approval. Current audited status: " + JSON.stringify(audit);
  async function askGemini() {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key="+encodeURIComponent(secretValue("GEMINI_API_KEY")), {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:[{role:"user",parts:[{text:message}]}],generationConfig:{maxOutputTokens:700}}),
      signal:AbortSignal.timeout(20000)
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error?.message || "Gemini request failed ("+response.status+")");
    const answer=data.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("\n");
    if(!answer) throw new Error("Gemini returned an empty response.");
    return answer;
  }
  async function askGroq() {
    const response=await fetch("https://api.groq.com/openai/v1/chat/completions",{
      method:"POST",headers:{"Authorization":"Bearer "+secretValue("GROQ_API_KEY"),"Content-Type":"application/json"},
      body:JSON.stringify({model:"openai/gpt-oss-20b",messages:[{role:"system",content:system},{role:"user",content:message}],temperature:0.2,max_completion_tokens:1200,include_reasoning:false}),
      signal:AbortSignal.timeout(20000)
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error?.message || "Groq request failed ("+response.status+")");
    const answer=data.choices?.[0]?.message?.content;
    if(!answer) throw new Error("Groq returned an empty response.");
    return answer;
  }
  try {
    let answer, provider;
    if (secretValue("GEMINI_API_KEY")) {
      try { answer=await askGemini(); provider="Gemini"; }
      catch (primaryError) {
        if (!secretValue("GROQ_API_KEY")) throw primaryError;
        answer=await askGroq(); provider="Groq (Gemini fallback)";
      }
    } else if (secretValue("GROQ_API_KEY")) {
      answer=await askGroq(); provider="Groq";
    } else {
      const connected = audit.google.connected && Boolean(googleSessionId);
      const vaultReady = audit.database.available;
      const missing = audit.integrations.filter(x => !x.ready).map(x => x.name);
      const answer = "लाइव जाँच पूरी।\nGoogle OAuth credentials: " + (audit.google.configured ? "configured" : "missing") + ".\nGoogle account authorization: " + (connected ? "active" : "pending") + ".\nEncrypted PostgreSQL vault: " + (vaultReady ? "ready" : "not ready") + ".\nAI providers: " + (audit.ai.gemini.configured ? "Gemini ready" : "Gemini key missing") + " / " + (audit.ai.groq.configured ? "Groq ready" : "Groq key missing") + ".\nOther integrations needing setup: " + (missing.length ? missing.join(", ") : "none") + ". API keys केवल Render Environment में डालें, चैट में नहीं।";
      return res.json({ok:true,provider:"Local operations agent",answer,audit});
    }
    res.json({ok:true,provider,answer,audit});
  } catch(error) { res.status(502).json({ok:false,error:"AI Agent provider error: "+error.message}); }
});


async function runStartupAIProviderCheck(){
 if(!vaultOperational||!tokenVault)return {tested:false,providers:{}};
 const providers={};
 for(const provider of ["gemini","groq"]){
  const key=provider==="gemini"?"GEMINI_API_KEY":"GROQ_API_KEY",apiKey=secretValue(key);
  if(!apiKey){providers[provider]={configured:false,tested:false,healthy:false};continue;}
  try{
   let response,data;
   if(provider==="gemini"){
    response=await fetchWithRetry("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key="+encodeURIComponent(apiKey),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents:[{parts:[{text:"Reply with exactly: AZAD COMMANDER READY"}]}],generationConfig:{maxOutputTokens:20}})},{attempts:2,timeoutMs:12000});
    data=await response.json().catch(()=>({}));
    if(!response.ok||!data.candidates?.[0]?.content?.parts?.length)throw Error(data.error?.message||"Gemini test failed.");
   }else{
    response=await fetchWithRetry("https://api.groq.com/openai/v1/chat/completions",{method:"POST",headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({model:"openai/gpt-oss-20b",messages:[{role:"user",content:"Reply with exactly: AZAD COMMANDER READY"}],max_completion_tokens:256,include_reasoning:false,temperature:0})},{attempts:2,timeoutMs:12000});
    data=await response.json().catch(()=>({}));
    if(!response.ok||!data.choices?.[0]?.message?.content)throw Error(data.error?.message||"Groq test failed.");
   }
   providers[provider]={configured:true,tested:true,healthy:true};
  }catch(e){providers[provider]={configured:true,tested:true,healthy:false,error:String(e.message||e).slice(0,300)};}
 }
 const healthy=Object.entries(providers).filter(([,v])=>v.healthy).map(([name])=>name);
 const selected=healthy.includes("gemini")?"gemini":healthy[0]||"";
 await tokenVault.saveSecret("AI_PROVIDER_TESTED",selected);
 runtimeSecrets.AI_PROVIDER_TESTED=selected;
 return {tested:healthy.length>0,provider:selected||null,providers,error:healthy.length?null:"No configured AI provider passed its live API test."};
}
async function initializeAgentRuntime(){
 if(!vaultOperational||!process.env.DATABASE_URL)return;
 const runtime=new AgentRuntime({connectionString:process.env.DATABASE_URL,handlers:{
 azad_web_browser_task:async(payload={},context={})=>{
  const base=secretValue("AZAD_WEB_AGENT_WORKER_URL"),token=secretValue("AZAD_WEB_AGENT_WORKER_TOKEN");
  if(!base||!token||!runtimeSecrets.AZAD_WEB_AGENT_WORKER_TESTED||AGENT_DEFINITIONS.find(item=>item.id==="azad_web_agent")?.status!=="active")throw Error("AZAD Web Agent worker must pass the live encrypted-connection test in this deployment before browser tasks can run.");
  const target=String(payload.url||"").trim(),goal=String(payload.goal||payload.originalCommand||payload.workflow?.originalCommand||"").trim().slice(0,3000),sourceCommand=String(payload.originalCommand||payload.workflow?.originalCommand||"");
  if(!target||goal.length<5)throw Error("Browser task requires a public HTTPS URL and a goal of at least 5 characters.");
  const sourceUrl=sourceCommand.match(/https:\/\/\S+/i)?.[0]?.replace(/[),.;]+$/,"");
  if(sourceCommand&&(!sourceUrl||new URL(sourceUrl).toString()!==new URL(target).toString()))throw Error("Browser target must exactly match a public HTTPS URL in the original user command.");
  const workerUrl=await validateExternalWorkerUrl(base);workerUrl.pathname="/v1/run";workerUrl.search="";workerUrl.hash="";
  const browserSessionId=String(payload.browserSessionId||"").trim();
  let browserSession=null;
  if(browserSessionId){
   if(!googleAccount?.email||!tokenVault||!vaultOperational)throw Error("An authenticated Google account and encrypted session vault are required to use a saved browser session.");
   browserSession=await tokenVault.getBrowserSession(googleAccount.email,browserSessionId);
   if(!browserSession)throw Error("Saved browser session was not found, has expired, or belongs to another account.");
  }
  const requestBody={url:target,goal,timeoutMs:Math.min(60000,Number(payload.timeoutMs)||30000),includeScreenshot:Boolean(payload.includeScreenshot),...(browserSession?{sessionState:browserSession.state,persistSession:true}:{})};
  const response=await fetch(workerUrl.toString(),{method:"POST",redirect:"error",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(requestBody),signal:context.signal});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||data.ok!==true||data.status!=="completed"||!data.result||typeof data.result.title!=="string")throw Error(String(data.error||"Browser worker returned an invalid or unsuccessful result.").slice(0,500));
  if(browserSession&&data.sessionState){
   const updated=await tokenVault.updateBrowserSession(googleAccount.email,browserSessionId,data.sessionState);
   if(!updated)throw Error("Browser task completed but its saved session expired or was deleted before updated state could be stored.");
  }
  return {source:"AZAD AI Web Agent",browser:"Playwright Chromium",workerTaskId:data.taskId||null,url:data.result.url,title:data.result.title,goal:data.result.goal||goal,headings:Array.isArray(data.result.headings)?data.result.headings.slice(0,100):[],links:Array.isArray(data.result.links)?data.result.links.slice(0,100):[],text:String(data.result.text||"").slice(0,20000),...(browserSession?{browserSessionId,sessionPersisted:Boolean(data.sessionState)}:{}),...(payload.includeScreenshot&&typeof data.result.screenshotBase64==="string"?{screenshotBase64:data.result.screenshotBase64.slice(0,2200000)}:{}),durationMs:Number(data.durationMs)||0,verifiedAt:new Date().toISOString()};
 },
 system_health_audit:async()=>{
  const workerUrl=secretValue("AZAD_WEB_AGENT_WORKER_URL");
  let worker={configured:Boolean(workerUrl),reachable:false,authenticationConfigured:false,status:workerUrl?"checking":"not_configured"};
  if(workerUrl){
   try{
    const target=await validateExternalWorkerUrl(workerUrl);target.pathname="/health";target.search="";target.hash="";
    const response=await fetch(target.toString(),{method:"GET",redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(6000)});
    const health=await response.json().catch(()=>({}));
    const identityValid=response.ok&&health.service==="azad-ai-web-agent-worker"&&health.browser==="playwright-chromium";
    worker={configured:true,reachable:identityValid,authenticationConfigured:health.authenticationConfigured===true,status:identityValid?(health.authenticationConfigured===true?"healthy":"degraded"):"unavailable"};
    await agentRuntime?.updateAgentHealth("azad_web_agent",worker.status==="healthy"?"healthy":worker.status==="degraded"?"degraded":"unavailable",worker.status==="healthy"?null:worker.status==="degraded"?"Worker is reachable but WEB_AGENT_WORKER_TOKEN is not configured.":"Worker health or identity check failed.").catch(()=>{});
   }catch(error){
    worker={configured:true,reachable:false,authenticationConfigured:false,status:"unavailable"};
    await agentRuntime?.updateAgentHealth("azad_web_agent","unavailable",String(error.message||"Worker health check failed.").slice(0,500)).catch(()=>{});
   }
  }
  return {checkedAt:new Date().toISOString(),service:"AZAD AI COMMANDER",vault:vaultStatus(),google:{configured:googleConfigReady(),connected:Boolean(googleAccount)},ai:{geminiConfigured:Boolean(secretValue("GEMINI_API_KEY")),groqConfigured:Boolean(secretValue("GROQ_API_KEY")),testedProvider:runtimeSecrets.AI_PROVIDER_TESTED||null},webAgentWorker:worker,resources:{memoryBytes:process.memoryUsage(),uptimeSeconds:Math.round(process.uptime())},modules:modules.map(({id,status})=>({id,status}))};
 },
 integration_audit:async()=>({checkedAt:new Date().toISOString(),integrations:integrations.map(x=>({id:x.id,name:x.name,configured:x.required.every(k=>Boolean(secretValue(k))),missing:x.required.filter(k=>!secretValue(k))}))}),
 youtube_analytics_report:async(payload={})=>{if(!googleAccount||!googleTokens)throw Error("Google account is not connected; authorize Google Analytics access first.");const endDate=String(payload.endDate||new Date(Date.now()-86400000).toISOString().slice(0,10)),startDate=String(payload.startDate||new Date(Date.now()-29*86400000).toISOString().slice(0,10));if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(startDate)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(endDate)||startDate>endDate)throw Error("Invalid YouTube Analytics date range.");const token=await getGoogleAccessToken();const url=new URL("https://youtubeanalytics.googleapis.com/v2/reports");url.search=new URLSearchParams({ids:"channel==MINE",startDate,endDate,metrics:"views,estimatedMinutesWatched,subscribersGained,subscribersLost",dimensions:"day",sort:"day"}).toString();const data=await googleFetch(url.toString(),token);return {source:"YouTube Analytics API",startDate,endDate,headers:data.columnHeaders||[],rows:data.rows||[],rowCount:(data.rows||[]).length,verifiedAt:new Date().toISOString()};},
 search_console_report:async(payload={})=>{if(!googleAccount||!googleTokens)throw Error("Google account is not connected; authorize Search Console access first.");const endDate=String(payload.endDate||new Date(Date.now()-3*86400000).toISOString().slice(0,10)),startDate=String(payload.startDate||new Date(Date.now()-33*86400000).toISOString().slice(0,10));if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(startDate)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(endDate)||startDate>endDate)throw Error("Invalid Search Console date range.");const token=await getGoogleAccessToken();const properties=await googleFetch("https://www.googleapis.com/webmasters/v3/sites",token);const siteUrl=String(payload.siteUrl||properties.siteEntry?.find(x=>x.permissionLevel&&x.siteUrl&&x.siteUrl.includes("primetrailgear.com"))?.siteUrl||properties.siteEntry?.find(x=>x.permissionLevel&&x.siteUrl&&x.siteUrl.includes("saashunterpro.com"))?.siteUrl||properties.siteEntry?.find(x=>x.permissionLevel&&x.siteUrl)?.siteUrl||"");if(!siteUrl)throw Error("No accessible Search Console property was found for the connected Google account.");const response=await fetch("https://www.googleapis.com/webmasters/v3/sites/"+encodeURIComponent(siteUrl)+"/searchAnalytics/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({startDate,endDate,dimensions:["query"],rowLimit:100,orderBy:[{field:"clicks",sortOrder:"DESCENDING"}]}),signal:AbortSignal.timeout(20000)});const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error?.message||"Search Console API request failed ("+response.status+").");return {source:"Google Search Console API",siteUrl,startDate,endDate,rows:data.rows||[],rowCount:(data.rows||[]).length,verifiedAt:new Date().toISOString()};},
 apify_actor_discovery:async(payload={})=>{const apiToken=secretValue("APIFY_API_TOKEN");if(!apiToken||!runtimeSecrets.APIFY_API_TESTED)throw Error("Apify account must be verified in Connections before Actor discovery.");const query=String(payload.query||"").trim();if(query.length<2||query.length>120)throw Error("Apify Actor search query must contain 2 to 120 characters.");const limit=Math.max(1,Math.min(20,Number(payload.limit)||10));const url=new URL("https://api.apify.com/v2/store");url.search=new URLSearchParams({search:query,limit:String(limit)}).toString();const response=await fetchWithRetry(url.toString(),{method:"GET",headers:{Authorization:"Bearer "+apiToken,Accept:"application/json"}},{attempts:2,timeoutMs:12000});const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error?.message||data.message||"Apify Store search failed ("+response.status+").");const items=data.data?.items||[];return {source:"Apify Store API",query,count:items.length,actors:items.map(actor=>({id:actor.id,title:actor.title||actor.name||"Untitled Actor",username:actor.username||null,name:actor.name||null,description:String(actor.description||"").slice(0,500),pricingModel:actor.currentPricingInfo?.pricingModel||"unknown",verified:Boolean(actor.isVerified),url:actor.url||null})),executionStarted:false,verifiedAt:new Date().toISOString()};},
 provider_health_audit:async()=>({checkedAt:new Date().toISOString(),...(await runStartupAIProviderCheck()),strategy:secretValue("GEMINI_API_KEY")&&secretValue("GROQ_API_KEY")?"gemini_primary_groq_fallback":secretValue("GEMINI_API_KEY")?"gemini_only":secretValue("GROQ_API_KEY")?"groq_only":"no_provider_configured"}),
 security_audit:async()=>({checkedAt:new Date().toISOString(),checks:{encryptedVault:{configured:vaultConfigured(),operational:vaultOperational,encryptionKeyConfigured:Boolean(process.env.TOKEN_ENCRYPTION_KEY)},googleOAuth:{configured:googleConfigReady(),connected:Boolean(googleAccount),refreshTokenAvailable:Boolean(googleTokens?.refreshToken),grantedScopes:googleTokens?.scope?String(googleTokens.scope).split(/\s+/).filter(Boolean):[]},aiProviders:{geminiConfigured:Boolean(secretValue("GEMINI_API_KEY")),groqConfigured:Boolean(secretValue("GROQ_API_KEY")),providerTested:Boolean(runtimeSecrets.AI_PROVIDER_TESTED)},integrationSecrets:{metaAppIdConfigured:Boolean(secretValue("META_APP_ID")),metaAppSecretConfigured:Boolean(secretValue("META_APP_SECRET")),apifyConfigured:Boolean(secretValue("APIFY_API_TOKEN"))}},exposedSecrets:false,notes:["Credential values are never included in this report.","OAuth account authorization is separate from OAuth client configuration.","External provider app review and publication permissions are not inferred."]})
 }});
 await runtime.initialize();agentRuntime=runtime;agentRuntimeError=null;
 // A prior successful setup marker is not sufficient after a process restart.
 // Re-check worker identity and authenticated Chromium navigation before re-enabling its queue executor.
 if(runtimeSecrets.AZAD_WEB_AGENT_WORKER_TESTED && secretValue("AZAD_WEB_AGENT_WORKER_URL") && secretValue("AZAD_WEB_AGENT_WORKER_TOKEN")){
  try{
   const workerBase=secretValue("AZAD_WEB_AGENT_WORKER_URL");
   const workerToken=secretValue("AZAD_WEB_AGENT_WORKER_TOKEN");
   const healthUrl=await validateExternalWorkerUrl(workerBase);
   healthUrl.pathname="/health";healthUrl.search="";healthUrl.hash="";
   const healthResponse=await fetchWithRetry(healthUrl.toString(),{method:"GET",redirect:"error",headers:{Accept:"application/json"}},{attempts:1,timeoutMs:8000});
   const health=await healthResponse.json().catch(()=>({}));
   if(!healthResponse.ok||health.service!=="azad-ai-web-agent-worker"||health.browser!=="playwright-chromium"||health.authenticationConfigured!==true) throw Error("Worker health verification failed.");
   const runUrl=new URL(healthUrl);runUrl.pathname="/v1/run";
   const runResponse=await fetchWithRetry(runUrl.toString(),{method:"POST",redirect:"error",headers:{Authorization:"Bearer "+workerToken,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({url:"https://example.com/",goal:"Verify public page navigation and extract its page title and main headings.",timeoutMs:20000})},{attempts:1,timeoutMs:30000});
   const run=await runResponse.json().catch(()=>({}));
   let resultHost="";try{resultHost=new URL(String(run.result?.url||"")).hostname;}catch{}
   if(!runResponse.ok||run.ok!==true||resultHost!=="example.com"||typeof run.result?.title!=="string"||!run.result.title.trim()||!Array.isArray(run.result?.headings)) throw Error("Authenticated browser smoke test failed.");
   await runtime.setWebAgentOperational(true);
   console.log("AZAD Web Agent startup verification passed; browser task executor activated.");
  }catch(error){
   // Fail closed: keep the agent planned if the worker is unreachable or its smoke test fails.
   await runtime.setWebAgentOperational(false).catch(()=>{});
   console.warn("AZAD Web Agent remains inactive; startup verification did not pass.");
  }
 }
 runtime.start();console.log("Persistent Commander agent registry and task worker initialized.");
}
app.get("/api/commander/schedules",requireGoogleSession,async(req,res)=>{if(!agentRuntime||!googleAccount?.email)return res.status(503).json({ok:false,error:"Persistent scheduler is unavailable."});try{return res.json({ok:true,schedules:await agentRuntime.listSchedulesForOwner(googleAccount.email)});}catch(e){return res.status(503).json({ok:false,error:"Schedule list unavailable."});}});
app.post("/api/commander/schedules",requireGoogleSession,async(req,res)=>{if(!isSameOriginRequest(req))return res.status(403).json({ok:false,error:"Same-origin request required."});if(!rateLimit("commander-schedules",req,10,60000))return res.status(429).json({ok:false,error:"Schedule request limit reached."});if(!agentRuntime||!googleAccount?.email)return res.status(503).json({ok:false,error:"Persistent scheduler is unavailable."});try{const schedule=await agentRuntime.createSchedule(googleAccount.email,req.body?.taskType,req.body?.payload||{},req.body?.runAt,req.body?.intervalMinutes??null,req.body?.priority??50);return res.status(201).json({ok:true,schedule});}catch(e){return res.status(400).json({ok:false,error:e.message});}});
app.delete("/api/commander/schedules/:scheduleId",requireGoogleSession,async(req,res)=>{if(!isSameOriginRequest(req))return res.status(403).json({ok:false,error:"Same-origin request required."});if(!agentRuntime||!googleAccount?.email)return res.status(503).json({ok:false,error:"Persistent scheduler is unavailable."});try{const deleted=await agentRuntime.deleteScheduleForOwner(googleAccount.email,req.params.scheduleId);return deleted?res.json({ok:true,deleted:true}):res.status(404).json({ok:false,error:"Schedule not found."});}catch(e){return res.status(400).json({ok:false,error:e.message});}});
app.get("/api/commander/api-keys",requireGoogleSession,async(req,res)=>{if(!tokenVault||!vaultOperational||!googleAccount?.email)return res.status(503).json({ok:false,error:"Encrypted API key storage is unavailable."});try{return res.json({ok:true,keys:await tokenVault.listApiKeys(googleAccount.email)});}catch(e){return res.status(503).json({ok:false,error:"Could not list API keys."});}});
app.post("/api/commander/api-keys",requireGoogleSession,async(req,res)=>{if(!isSameOriginRequest(req))return res.status(403).json({ok:false,error:"Same-origin request required."});if(!rateLimit("api-key-management",req,5,60000))return res.status(429).json({ok:false,error:"API key management limit reached."});if(!tokenVault||!vaultOperational||!googleAccount?.email)return res.status(503).json({ok:false,error:"Encrypted API key storage is unavailable."});try{const key=await tokenVault.createApiKey(googleAccount.email,req.body?.name,req.body?.role||"operator");return res.status(201).json({ok:true,key,message:"Copy this key now. It is displayed only once."});}catch(e){return res.status(400).json({ok:false,error:e.message});}});


app.post("/api/commander/api-keys/:keyId/rotate",requireGoogleSession,async(req,res)=>{if(!isSameOriginRequest(req))return res.status(403).json({ok:false,error:"Same-origin request required."});if(!rateLimit("api-key-management",req,5,60000))return res.status(429).json({ok:false,error:"API key management limit reached."});if(!tokenVault||!vaultOperational||!googleAccount?.email)return res.status(503).json({ok:false,error:"Encrypted API key storage is unavailable."});try{const key=await tokenVault.rotateApiKey(googleAccount.email,req.params.keyId);return res.json({ok:true,key,message:"The previous key was revoked. Copy the replacement key now; it is shown only once."});}catch(e){return res.status(400).json({ok:false,error:e.message});}});
app.delete("/api/commander/api-keys/:keyId",requireGoogleSession,async(req,res)=>{if(!isSameOriginRequest(req))return res.status(403).json({ok:false,error:"Same-origin request required."});if(!tokenVault||!vaultOperational||!googleAccount?.email)return res.status(503).json({ok:false,error:"Encrypted API key storage is unavailable."});try{const revoked=await tokenVault.revokeApiKey(googleAccount.email,req.params.keyId);return revoked?res.json({ok:true,revoked:true}):res.status(404).json({ok:false,error:"API key not found or already revoked."});}catch(e){return res.status(400).json({ok:false,error:e.message});}});
app.post("/v1/schedules",requireApiKey,requireApiRole("operator"),async(req,res)=>{if(!agentRuntime)return res.status(503).json({ok:false,error:"Persistent scheduler is unavailable."});try{const schedule=await agentRuntime.createSchedule(req.apiKey.owner_id,req.body?.taskType,req.body?.payload||{},req.body?.runAt,req.body?.intervalMinutes??null,req.body?.priority??50);return res.status(201).json({ok:true,schedule});}catch(e){return res.status(400).json({ok:false,error:e.message});}});
app.get("/v1/schedules",requireApiKey,async(req,res)=>{try{return res.json({ok:true,schedules:await agentRuntime.listSchedulesForOwner(req.apiKey.owner_id)});}catch(e){return res.status(503).json({ok:false,error:"Schedule list unavailable."});}});
app.delete("/v1/schedules/:scheduleId",requireApiKey,requireApiRole("operator"),async(req,res)=>{try{const deleted=await agentRuntime.deleteScheduleForOwner(req.apiKey.owner_id,req.params.scheduleId);return deleted?res.json({ok:true,deleted:true}):res.status(404).json({ok:false,error:"Schedule not found."});}catch(e){return res.status(400).json({ok:false,error:e.message});}});
app.post("/v1/tasks",requireApiKey,requireApiRole("operator"),async(req,res)=>{if(!agentRuntime)return res.status(503).json({ok:false,error:"Persistent task queue is unavailable."});try{const type=validateTaskType(req.body?.taskType);const payload=req.body?.payload&&typeof req.body.payload==="object"&&!Array.isArray(req.body.payload)?req.body.payload:{};if(type==="azad_web_browser_task"){const target=String(payload.url||"").trim(),goal=String(payload.goal||"").trim();if(!target||!goal)throw Error("Browser tasks require payload.url and payload.goal.");const parsed=new URL(target);if(parsed.protocol!=="https:")throw Error("Browser task URLs must use HTTPS.");payload.originalCommand=String(payload.originalCommand||target+" "+goal).slice(0,3000);}const key=req.get("Idempotency-Key")||req.body?.idempotencyKey||null;const task=await agentRuntime.enqueue(type,payload,req.body?.priority??50,key,req.apiKey.owner_id);return res.status(task.deduplicated?200:202).json({ok:true,task});}catch(e){return res.status(400).json({ok:false,error:e.message});}});
app.get("/v1/tasks",requireApiKey,async(req,res)=>{try{return res.json({ok:true,tasks:await agentRuntime.listTasksForOwner(req.apiKey.owner_id,req.query.limit)});}catch(e){return res.status(503).json({ok:false,error:"Task list unavailable."});}});
app.get("/v1/tasks/:taskId",requireApiKey,async(req,res)=>{try{const task=await agentRuntime.getTaskForOwner(req.params.taskId,req.apiKey.owner_id);return task?res.json({ok:true,task}):res.status(404).json({ok:false,error:"Task not found."});}catch(e){return res.status(503).json({ok:false,error:"Task lookup unavailable."});}});
app.get("/v1/tasks/:taskId/result",requireApiKey,async(req,res)=>{try{const task=await agentRuntime.getTaskForOwner(req.params.taskId,req.apiKey.owner_id);return task?res.json({ok:true,taskId:task.task_id,status:task.status,result:task.result}):res.status(404).json({ok:false,error:"Task not found."});}catch(e){return res.status(503).json({ok:false,error:"Task result unavailable."});}});
app.get("/v1/tasks/:taskId/events",requireApiKey,async(req,res)=>{try{const events=await agentRuntime.listTaskEventsForOwner(req.params.taskId,req.apiKey.owner_id,req.query.limit);return res.json({ok:true,events});}catch(e){return res.status(404).json({ok:false,error:"Task events not found."});}});
app.post("/v1/tasks/:taskId/cancel",requireApiKey,requireApiRole("operator"),async(req,res)=>{try{return res.json({ok:true,task:await agentRuntime.cancelTaskForOwner(req.params.taskId,req.apiKey.owner_id)});}catch(e){return res.status(404).json({ok:false,error:"Task not found or not cancellable."});}});
app.get("/v1/agents",requireApiKey,async(_req,res)=>{try{return res.json({ok:true,agents:await agentRuntime.listAgents()});}catch(e){return res.status(503).json({ok:false,error:"Agent registry unavailable."});}});
app.get("/v1/health",requireApiKey,async(_req,res)=>{try{return res.json({ok:true,service:"AZAD AI WEB AGENT",runtime:await agentRuntime.getStatus(),vault:vaultStatus(),resources:{memoryBytes:process.memoryUsage(),uptimeSeconds:Math.round(process.uptime())},timestamp:new Date().toISOString()});}catch(e){return res.status(503).json({ok:false,error:"Runtime health unavailable."});}});
app.get("/v1/usage",requireApiKey,async(req,res)=>{try{return res.json({ok:true,usage:{...(await agentRuntime.getUsageForOwner(req.apiKey.owner_id)),apiRequestsToday:Number(req.apiKey.daily_request_count)||0,apiDailyLimit:Number(req.apiKey.daily_limit)||1000}});}catch(e){return res.status(503).json({ok:false,error:"Usage unavailable."});}});
app.get("/v1/sessions",requireApiKey,async(req,res)=>{try{return res.json({ok:true,sessions:await tokenVault.listBrowserSessions(req.apiKey.owner_id)});}catch(e){return res.status(503).json({ok:false,error:"Browser sessions unavailable."});}});
app.get("/v1/workers",requireApiKey,async(_req,res)=>{const configured=Boolean(secretValue("AZAD_WEB_AGENT_WORKER_URL")&&secretValue("AZAD_WEB_AGENT_WORKER_TOKEN"));return res.json({ok:true,workers:[{id:"azad-web-agent-worker",configured,verified:Boolean(runtimeSecrets.AZAD_WEB_AGENT_WORKER_TESTED),url:secretValue("AZAD_WEB_AGENT_WORKER_URL")||null}]});});
app.get("/v1/analytics",requireApiKey,async(req,res)=>{try{return res.json({ok:true,analytics:await agentRuntime.getAnalyticsForOwner(req.apiKey.owner_id,req.query.hours)});}catch(e){return res.status(503).json({ok:false,error:"Analytics unavailable."});}});
app.get("/api/commander/runtime",async(_req,res)=>{if(!agentRuntime)return res.status(503).json({ok:false,ready:false,error:agentRuntimeError||"Persistent agent runtime is starting or database is unavailable.",vault:vaultStatus()});try{return res.json({ok:true,...await agentRuntime.getStatus()});}catch(e){return res.status(503).json({ok:false,ready:false,error:"Could not read runtime status."});}});
app.get("/api/commander/analytics",requireGoogleSession,async(req,res)=>{if(!agentRuntime)return res.status(503).json({ok:false,error:"Persistent task queue is unavailable."});try{const analytics=await agentRuntime.getAnalytics(req.query.hours);return res.json({ok:true,analytics});}catch(e){return res.status(503).json({ok:false,error:"Could not load Commander analytics."});}});
app.post("/api/commander/sessions",requireGoogleSession,async(req,res)=>{if(!isSameOriginRequest(req))return res.status(403).json({ok:false,error:"Same-origin request required."});if(!rateLimit("browser-sessions",req,10,60000))return res.status(429).json({ok:false,error:"Browser session request limit reached."});if(!tokenVault||!vaultOperational||!googleAccount?.email)return res.status(503).json({ok:false,error:"Encrypted browser session vault is unavailable."});try{const session=await tokenVault.createBrowserSession(googleAccount.email,req.body?.label,req.body?.state,req.body?.ttlHours??24);return res.status(201).json({ok:true,session});}catch(e){return res.status(400).json({ok:false,error:e.message});}});
app.get("/api/commander/sessions",requireGoogleSession,async(_req,res)=>{if(!tokenVault||!vaultOperational||!googleAccount?.email)return res.status(503).json({ok:false,error:"Encrypted browser session vault is unavailable."});try{return res.json({ok:true,sessions:await tokenVault.listBrowserSessions(googleAccount.email)});}catch(e){return res.status(503).json({ok:false,error:"Could not list browser sessions."});}});
app.get("/api/commander/sessions/:sessionId",requireGoogleSession,async(req,res)=>{if(!tokenVault||!vaultOperational||!googleAccount?.email)return res.status(503).json({ok:false,error:"Encrypted browser session vault is unavailable."});try{const session=await tokenVault.getBrowserSession(googleAccount.email,req.params.sessionId);return session?res.json({ok:true,session}):res.status(404).json({ok:false,error:"Browser session not found or expired."});}catch(e){return res.status(400).json({ok:false,error:e.message});}});
app.delete("/api/commander/sessions/:sessionId",requireGoogleSession,async(req,res)=>{if(!isSameOriginRequest(req))return res.status(403).json({ok:false,error:"Same-origin request required."});if(!rateLimit("browser-sessions",req,10,60000))return res.status(429).json({ok:false,error:"Browser session request limit reached."});if(!tokenVault||!vaultOperational||!googleAccount?.email)return res.status(503).json({ok:false,error:"Encrypted browser session vault is unavailable."});try{const deleted=await tokenVault.deleteBrowserSession(googleAccount.email,req.params.sessionId);return deleted?res.json({ok:true,deleted:true}):res.status(404).json({ok:false,error:"Browser session not found."});}catch(e){return res.status(400).json({ok:false,error:e.message});}});
app.get("/api/commander/agents",async(_req,res)=>{if(!agentRuntime)return res.status(503).json({ok:false,error:"Persistent agent registry is unavailable."});try{return res.json({ok:true,agents:await agentRuntime.listAgents()});}catch(e){return res.status(503).json({ok:false,error:"Could not read agent registry."});}});
app.get("/api/commander/agents/:agentId/runs",async(req,res)=>{if(!agentRuntime)return res.status(503).json({ok:false,error:"Persistent agent registry is unavailable."});try{return res.json({ok:true,runs:await agentRuntime.listAgentRuns(req.params.agentId,req.query.limit)});}catch(e){const status=e.message==="Agent ID is required."?400:503;return res.status(status).json({ok:false,error:status===400?e.message:"Could not read agent execution history."});}});
app.get("/api/commander/tasks/:taskId/events",requireGoogleSession,async(req,res)=>{if(!agentRuntime)return res.status(503).json({ok:false,error:"Persistent task queue is unavailable."});try{const events=await agentRuntime.listTaskEvents(req.params.taskId,req.query.limit);return res.json({ok:true,events});}catch(e){return res.status(400).json({ok:false,error:e.message});}});
app.get("/api/commander/tasks",async(req,res)=>{if(!agentRuntime)return res.status(503).json({ok:false,error:"Persistent task queue is unavailable."});try{return res.json({ok:true,tasks:await agentRuntime.listTasks(req.query.limit)});}catch(e){return res.status(503).json({ok:false,error:"Could not read task history."});}});
app.post("/api/commander/tasks",async(req,res)=>{if(!isSameOriginRequest(req))return res.status(403).json({ok:false,error:"Same-origin request required."});if(!rateLimit("commander-tasks",req,10,60000))return res.status(429).json({ok:false,error:"Task request limit reached."});if(!agentRuntime)return res.status(503).json({ok:false,error:"Persistent task queue is unavailable."});try{const type=validateTaskType(req.body?.taskType);const key=req.get("Idempotency-Key")||req.body?.idempotencyKey||null;const payload={trigger:"user_command"};if(type==="azad_web_browser_task"&&req.body?.browserSessionId){if(!hasGoogleSession(req))return res.status(401).json({ok:false,error:"Google authentication is required to attach a saved browser session."});payload.browserSessionId=String(req.body.browserSessionId).trim();}const task=await agentRuntime.enqueue(type,payload,90,key);return res.status(task.deduplicated?200:202).json({ok:true,task,message:task.deduplicated?"Duplicate request matched an existing task.":"Task added to the persistent execution queue."});}catch(e){return res.status(400).json({ok:false,error:e.message});}});

app.post("/api/commander/workflows",async(req,res)=>{if(!isSameOriginRequest(req))return res.status(403).json({ok:false,error:"Same-origin request required."});if(!rateLimit("commander-workflows",req,5,60000))return res.status(429).json({ok:false,error:"Workflow request limit reached."});if(!agentRuntime)return res.status(503).json({ok:false,error:"Persistent task queue is unavailable."});try{const plan=validateWorkflow(req.body?.steps);const workflowId=crypto.randomUUID();const tasks=await agentRuntime.enqueueWorkflow(plan,{workflowId,source:"commander"});return res.status(202).json({ok:true,workflowId,tasks,message:"Validated workflow stored in the persistent queue. Dependencies are enforced by the worker."});}catch(error){return res.status(400).json({ok:false,error:error.message});}});
app.get("/api/commander/workflows/:workflowId",async(req,res)=>{if(!agentRuntime)return res.status(503).json({ok:false,error:"Persistent task queue is unavailable."});try{const workflow=await agentRuntime.getWorkflow(req.params.workflowId);if(!workflow)return res.status(404).json({ok:false,error:"Workflow not found."});return res.json({ok:true,workflow});}catch(e){const status=e.message==="A valid workflow ID is required."?400:503;return res.status(status).json({ok:false,error:status===400?e.message:"Could not read workflow status."});}});
app.post("/api/commander/tasks/:taskId/retry",async(req,res)=>{if(!isSameOriginRequest(req))return res.status(403).json({ok:false,error:"Same-origin request required."});if(!rateLimit("commander-task-actions",req,10,60000))return res.status(429).json({ok:false,error:"Task action limit reached."});if(!agentRuntime)return res.status(503).json({ok:false,error:"Persistent task queue is unavailable."});try{return res.json({ok:true,task:await agentRuntime.retryTask(req.params.taskId),message:"Failed task returned to the queue."});}catch(e){return res.status(409).json({ok:false,error:e.message});}});
app.post("/api/commander/tasks/:taskId/cancel",async(req,res)=>{if(!isSameOriginRequest(req))return res.status(403).json({ok:false,error:"Same-origin request required."});if(!rateLimit("commander-task-actions",req,10,60000))return res.status(429).json({ok:false,error:"Task action limit reached."});if(!agentRuntime)return res.status(503).json({ok:false,error:"Persistent task queue is unavailable."});try{const task=await agentRuntime.cancelTask(req.params.taskId);return res.json({ok:true,task,message:task.status==="cancel_requested"?"Cancellation requested; the active handler will stop cooperatively.":"Queued task cancelled."});}catch(e){return res.status(409).json({ok:false,error:e.message});}});
app.get("/health", (_req, res) => res.json({ ok: true, service: "azad-ai-commander", vault: vaultStatus(), agentRuntime: Boolean(agentRuntime), timestamp: new Date().toISOString() }));
function currentModules() {
  return modules.map(item => item.id === "youtube_skill_runner" && runtimeSecrets.YOUTUBE_SKILL_RUNNER_TESTED
    ? { ...item, status: "ready", description: "Authenticated isolated runner verified against the pinned upstream revision and all nine allowlisted tools. Publishing remains disabled." }
    : item.id === "azad_web_agent" && runtimeSecrets.AZAD_WEB_AGENT_WORKER_TESTED && AGENT_DEFINITIONS.find(agent => agent.id === "azad_web_agent")?.status === "active"
      ? { ...item, status: "queue_connected", description: "Authenticated Playwright Chromium worker passed a live smoke test and is activated for public read-only tasks in the persistent Commander queue." }
      : item);
}
app.get("/api/status", (_req, res) => {
  const statuses = integrations.map(integrationStatus);
  res.json({ ok: true, service: "AZAD AI COMMANDER", timestamp: new Date().toISOString(), modules: currentModules(), integrations: statuses, vault: vaultStatus(), summary: { total: statuses.length, configured: statuses.filter(x => x.verified || x.status === "credentials_present").length, pending: statuses.filter(x => !x.verified).length } });
});
app.get("/api/modules", (_req, res) => res.json({ modules: currentModules() }));
app.get("/api/integrations", (_req, res) => res.json({ integrations: integrations.map(integrationStatus) }));
app.get("/api/config/requirements", (_req, res) => res.json({ note: "Set secrets in Render Environment. Secret values are never returned by this API.", integrations: integrations.map(({id,name,provider,required,docs}) => ({id,name,provider,required,docs})) }));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
if (require.main === module) {
  initializeVault().finally(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`AZAD AI COMMANDER listening on ${PORT}`);
      runStartupAIProviderCheck().then(r=>console.log(r.tested?"AI provider startup check passed: "+r.provider:"AI provider startup check pending.")).catch(e=>console.error("AI provider startup check failed:",e.message));
      initializeAgentRuntime().catch(e=>{agentRuntimeError="Persistent runtime initialization failed: "+e.message;console.error(agentRuntimeError);});
    });
  });
}

module.exports = app;
