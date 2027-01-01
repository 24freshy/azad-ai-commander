const express = require("express");
const path = require("path");
const crypto = require("crypto");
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
  { id: "meta", name: "Facebook / Instagram Graph API", provider: "Meta", required: ["META_APP_ID", "META_APP_SECRET", "META_REDIRECT_URI"], docs: "https://developers.facebook.com/apps/" },
  { id: "gemini", name: "Gemini AI", provider: "Google AI", required: ["GEMINI_API_KEY"], docs: "https://aistudio.google.com/app/apikey" },
  { id: "groq", name: "Groq AI", provider: "Groq", required: ["GROQ_API_KEY"], docs: "https://console.groq.com/keys" }
];
const modules = [
  { id: "youtube", name: "YouTube Studio", status: "ready_for_connection", description: "Channel workflow and video production controls" },
  { id: "seo", name: "SEO Command", status: "ready_for_connection", description: "Search visibility and content operations" },
  { id: "social", name: "Social Command", status: "ready_for_connection", description: "Cross-platform publishing workflow" },
  { id: "analytics", name: "Analytics", status: "ready_for_connection", description: "Unified performance reporting" }
];
function integrationStatus(item) {
  const configured = item.required.every((key) => Boolean(process.env[key]));
  return { id: item.id, name: item.name, provider: item.provider, status: configured ? "credentials_present" : "needs_credentials", missing: item.required.filter((key) => !process.env[key]), docs: item.docs };
}

const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
  "https://www.googleapis.com/auth/webmasters.readonly"
];
let googleAccount = null;
let googleTokens = null;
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
function googleAccountStatus() {
  return { configured: googleConfigReady(), connected: Boolean(googleAccount), connectedAt: googleAccount?.connectedAt || null, storage: "memory_only_until_persistent_token_vault_is_configured" };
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
  const state = crypto.randomBytes(32).toString("hex");
  const signature = signState(state);
  res.setHeader("Set-Cookie", "azad_google_oauth=" + state + "." + signature + "; HttpOnly; Secure; SameSite=Lax; Path=/auth/google/callback; Max-Age=600");
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.search = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: process.env.GOOGLE_REDIRECT_URI, response_type: "code", scope: GOOGLE_SCOPES.join(" "), access_type: "offline", prompt: "consent", include_granted_scopes: "true", state }).toString();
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
    const grantedScopes = String(tokenData.scope || "").split(/\\s+/).filter(Boolean);\n    if (!GOOGLE_SCOPES.every((scope) => grantedScopes.includes(scope))) throw new Error("Google did not grant every requested read-only scope.");\n    const [profile, channels] = await Promise.all([
      googleFetch("https://openidconnect.googleapis.com/v1/userinfo", tokenData.access_token),
      googleFetch("https://youtube.googleapis.com/youtube/v3/channels?part=snippet&mine=true", tokenData.access_token)
    ]);
    const channel = channels.items?.[0];
    googleTokens = { accessToken: tokenData.access_token, refreshToken: tokenData.refresh_token || null, expiresAt: Date.now() + Number(tokenData.expires_in || 3600) * 1000, scope: tokenData.scope || "" };
    googleAccount = { email: profile.email || null, channelTitle: channel?.snippet?.title || null, channelId: channel?.id || null, connectedAt: new Date().toISOString() };
    res.redirect("/?google=connected");
  } catch (error) {
    googleTokens = null;
    googleAccount = null;
    res.redirect("/?google=error");
  }
});
app.get("/api/account/google", (_req, res) => res.json(googleAccountStatus()));
app.post("/api/account/google/disconnect", (req, res) => {
  if (!isSameOriginRequest(req)) return res.status(403).json({ ok: false, error: "Same-origin request required." });
  googleTokens = null;
  googleAccount = null;
  res.json({ ok: true, ...googleAccountStatus() });
});

app.get("/health", (_req, res) => res.json({ ok: true, service: "azad-ai-commander", timestamp: new Date().toISOString() }));
app.get("/api/status", (_req, res) => {
  const statuses = integrations.map(integrationStatus);
  res.json({ ok: true, service: "AZAD AI COMMANDER", timestamp: new Date().toISOString(), modules, integrations: statuses, summary: { total: statuses.length, configured: statuses.filter(x => x.status === "credentials_present").length, pending: statuses.filter(x => x.status !== "credentials_present").length } });
});
app.get("/api/modules", (_req, res) => res.json({ modules }));
app.get("/api/integrations", (_req, res) => res.json({ integrations: integrations.map(integrationStatus) }));
app.get("/api/config/requirements", (_req, res) => res.json({ note: "Set secrets in Render Environment. Secret values are never returned by this API.", integrations: integrations.map(({id,name,provider,required,docs}) => ({id,name,provider,required,docs})) }));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
if (require.main === module) {
  app.listen(PORT, "0.0.0.0", () => console.log(`AZAD AI COMMANDER listening on ${PORT}`));
}

module.exports = app;
