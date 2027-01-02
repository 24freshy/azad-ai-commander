const TASK_ROUTES = [
  {
    taskType: "system_health_audit",
    agent: "system_health",
    patterns: [
      /\b(run|start|perform|do)\b.*\b(system|full|complete)?\s*health\s*(check|audit)?\b/i,
      /\bhealth\s*(check|audit)\b/i,
      /सिस्टम.*(हेल्थ|स्वास्थ्य).*(जाँच|जांच|चेक)/i
    ]
  },
  {
    taskType: "integration_audit",
    agent: "integration_api",
    patterns: [
      /\b(run|start|perform|do)\b.*\b(integration|connection)\s*(check|audit|verification)?\b/i,
      /\b(audit|verify|check)\b.*\b(integrations|connections)\b/i,
      /(कनेक्शन|इंटीग्रेशन).*(जाँच|जांच|ऑडिट|चेक)/i
    ]
  }
];

function resolveCommanderWorkflow(message) {\n  const input = String(message || "").trim();\n  if (!input) return null;\n  if (/(full|complete|comprehensive)\\s+(system\\s+)?(audit|check)|पूरे सिस्टम की जाँच|सिस्टम की पूरी जाँच|सभी कनेक्शन और सिस्टम/i.test(input)) return [{id:"system",taskType:"system_health_audit",payload:{scope:"full_system"},priority:95},{id:"integrations",taskType:"integration_audit",dependsOn:["system"],payload:{scope:"all_integrations"},priority:90}];\n  return null;\n}\n\nfunction resolveCommanderTask(message) {
  const input = String(message || "").trim();
  if (!input) return null;
  return TASK_ROUTES.find(route => route.patterns.some(pattern => pattern.test(input))) || null;
}

module.exports = { TASK_ROUTES, resolveCommanderTask, resolveCommanderWorkflow };
