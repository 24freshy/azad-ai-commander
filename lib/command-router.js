const TASK_ROUTES = [
  { taskType: "azad_web_browser_task", agent: "azad_web_agent", patterns: [/\b(open|visit|browse|research|inspect|extract|read)\b.*https:\/\//i, /वेबसाइट.*https:\/\//i] },
  { taskType: "system_health_audit", agent: "system_health", patterns: [
    /\b(run|start|perform|do)\b.*\b(system|full|complete)?\s*health\s*(check|audit)?\b/i,
    /\bhealth\s*(check|audit)\b/i,
    /सिस्टम.*(हेल्थ|स्वास्थ्य).*(जाँच|जांच|चेक)/i
  ]},
  { taskType: "integration_audit", agent: "integration_api", patterns: [
    /\b(run|start|perform|do)\b.*\b(integration|connection)\s*(check|audit|verification)?\b/i,
    /\b(audit|verify|check)\b.*\b(integrations|connections)\b/i,
    /(कनेक्शन|इंटीग्रेशन).*(जाँच|जांच|ऑडिट|चेक)/i
  ]},
  { taskType: "youtube_analytics_report", agent: "analytics", patterns: [/youtube.*(analytics|views|watch time|subscribers|report)/i, /(यूट्यूब|यूट्यूब चैनल).*(एनालिटिक्स|व्यू|रिपोर्ट)/i] },
  { taskType: "search_console_report", agent: "analytics", patterns: [/search console|search performance|organic queries|search queries/i, /(सर्च कंसोल|ऑर्गेनिक क्वेरी|सर्च परफॉर्मेंस)/i] },
  { taskType: "apify_actor_discovery", agent: "research", patterns: [/apify.*(actor|store|research|search)/i, /(अपिफाई|एपिफाई).*(एक्टर|रिसर्च|सर्च)/i] }
];
function resolveCommanderWorkflow(message) {
  const input = String(message || "").trim();
  if (!input) return null;
  if (/(full|complete|comprehensive)\s+(system\s+)?(audit|check)|full autonomy|master system prompt|complete digital operations|azad ai commander|पूरे सिस्टम की जाँच|सिस्टम की पूरी जाँच|सभी कनेक्शन और सिस्टम|पूरा सिस्टम|सभी एजेंट|सभी सेवाओं की जाँच/i.test(input)) {
    return [
      { id: "system", taskType: "system_health_audit", payload: { scope: "full_system" }, priority: 95 },
      { id: "providers", taskType: "provider_health_audit", payload: { scope: "configured_ai_providers" }, priority: 92 },
      { id: "security", taskType: "security_audit", payload: { scope: "vault_oauth_and_permissions" }, priority: 90 },
      { id: "integrations", taskType: "integration_audit", dependsOn: ["system"], payload: { scope: "all_integrations" }, priority: 90 }
    ];
  }
  return null;
}
function resolveCommanderTask(message) {
  const input = String(message || "").trim();
  if (!input) return null;
  return TASK_ROUTES.find(route => route.patterns.some(pattern => pattern.test(input))) || null;
}
module.exports = { TASK_ROUTES, resolveCommanderTask, resolveCommanderWorkflow };
