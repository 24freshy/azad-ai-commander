const express = require("express");
const path = require("path");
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
