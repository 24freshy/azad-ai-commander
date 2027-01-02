const test=require("node:test");const assert=require("node:assert/strict");const {AgentRuntime,sanitizeEventDetails,AGENT_DEFINITIONS,TASK_DEFINITIONS,SCHEDULED_JOBS,SUPPORTED_TASK_TYPES,getTaskDefinition,validateTaskType,validateWorkflow,retryDelayMs}=require("../lib/agent-runtime");
test("agent registry contains 50 unique agents with explicit permissions and dependencies",()=>{const ids=AGENT_DEFINITIONS.map(x=>x.id);assert.equal(ids.length,50);assert.equal(new Set(ids).size,50);assert.ok(AGENT_DEFINITIONS.every(x=>Array.isArray(x.capabilities)&&Array.isArray(x.permissions)&&Array.isArray(x.dependencies)));assert.equal(AGENT_DEFINITIONS.filter(x=>x.status==="active").length,8);assert.equal(AGENT_DEFINITIONS.filter(x=>x.status==="planned").length,42);assert.ok(AGENT_DEFINITIONS.some(x=>x.id==="sales_development"&&x.status==="planned"&&x.capabilities.includes("sellbird_prospect_research")));assert.ok(AGENT_DEFINITIONS.some(x=>x.id==="azad_web_agent"&&x.status==="planned"&&x.capabilities.includes("azad_web_automation")));assert.ok(AGENT_DEFINITIONS.some(x=>x.id==="video_production"&&x.status==="planned"&&x.capabilities.includes("open_generative_ai_media_generation")&&x.capabilities.includes("moneyprinterturbo_video_generation")));const webSpecialists=AGENT_DEFINITIONS.filter(x=>x.id.startsWith("web_"));assert.equal(webSpecialists.length,24);assert.ok(webSpecialists.every(x=>x.status==="planned"&&x.permissions.length===0&&x.capabilities.length>0));assert.ok(webSpecialists.some(x=>x.id==="web_chief_orchestrator"&&x.name==="Chief Web Orchestrator"));assert.ok(webSpecialists.some(x=>x.id==="web_browser_automation"&&x.name==="Browser Automation Agent"));assert.ok(webSpecialists.some(x=>x.id==="web_memory_context"&&x.name==="Memory and Context Agent"));assert.ok(AGENT_DEFINITIONS.some(x=>x.id==="chief_orchestrator"&&x.status==="active"));assert.ok(AGENT_DEFINITIONS.some(x=>x.id==="security"&&x.status==="active"));assert.ok(AGENT_DEFINITIONS.some(x=>x.id==="seo_growth"&&x.status==="planned"));assert.ok(AGENT_DEFINITIONS.some(x=>x.id==="youtube_operations"&&x.status==="planned"));assert.ok(AGENT_DEFINITIONS.some(x=>x.id==="analytics"&&x.status==="active"&&x.capabilities.includes("youtube_analytics_readonly")&&x.capabilities.includes("search_console_readonly")));});
test("only implemented built-in tasks can enter persistent queue",()=>{assert.deepEqual(SUPPORTED_TASK_TYPES,["azad_web_browser_task","system_health_audit","integration_audit","provider_health_audit","security_audit","youtube_analytics_report","search_console_report","apify_actor_discovery"]);assert.equal(validateTaskType("system_health_audit"),"system_health_audit");assert.throws(()=>validateTaskType("social_publish"),/Unsupported task type/);});
test("retry delay grows exponentially and is capped",()=>{assert.equal(retryDelayMs(1),1000);assert.equal(retryDelayMs(2),2000);assert.equal(retryDelayMs(20),300000);});
test("workflow planner validates task types and dependency graphs",()=>{const plan=validateWorkflow([{id:"audit",taskType:"system_health_audit"},{id:"connections",taskType:"integration_audit",dependsOn:["audit"]}]);assert.equal(plan.length,2);assert.deepEqual(plan[1].dependsOn,["audit"]);assert.throws(()=>validateWorkflow([{id:"x",taskType:"system_health_audit",dependsOn:["y"]}]),/unknown or identical/);assert.throws(()=>validateWorkflow([{id:"x",taskType:"system_health_audit",dependsOn:["y"]},{id:"y",taskType:"integration_audit",dependsOn:["x"]}]),/cycles/);assert.throws(()=>validateWorkflow([{id:"x",taskType:"shell_command"}]),/Unsupported task type/);});

test("natural-language analytics commands route to the Analytics Agent",()=>{const {resolveCommanderTask}=require("../lib/command-router");assert.equal(resolveCommanderTask("Show YouTube Analytics report")?.taskType,"youtube_analytics_report");assert.equal(resolveCommanderTask("Search Console performance report")?.taskType,"search_console_report");assert.equal(resolveCommanderTask("Search Apify actors for web research")?.taskType,"apify_actor_discovery");assert.equal(resolveCommanderTask("Research this website https://example.com and extract its main headings")?.taskType,"azad_web_browser_task");});

test("natural-language full audit creates a dependency-aware workflow",()=>{const {resolveCommanderWorkflow}=require("../lib/command-router");const plan=resolveCommanderWorkflow("पूरे सिस्टम की जाँच करें");assert.equal(plan.length,4);assert.equal(plan[0].taskType,"system_health_audit");assert.equal(plan[1].taskType,"provider_health_audit");assert.equal(plan[2].taskType,"security_audit");assert.deepEqual(plan[3].dependsOn,["system"]);assert.equal(resolveCommanderWorkflow("hello"),null);assert.equal(resolveCommanderWorkflow("Build full autonomy for AZAD AI COMMANDER").length,4);assert.equal(resolveCommanderWorkflow("Complete digital operations").length,4);});

const {extractJson,validatePlannerOutput}=require("../lib/ai-planner");
test("structured planner accepts only implemented workflow task types",()=>{
 const parsed=validatePlannerOutput('{"intent":"workflow","reason":"audit","steps":[{"id":"health","taskType":"system_health_audit"},{"id":"integrations","taskType":"integration_audit","dependsOn":["health"]}]}');
 assert.equal(parsed.intent,"workflow");assert.equal(parsed.steps.length,2);
 assert.throws(()=>validatePlannerOutput('{"intent":"workflow","steps":[{"id":"publish","taskType":"youtube_publish"}]}'),/Unsupported task type/);
});
test("structured planner fails closed on malformed JSON, unknown intents and dependency cycles",()=>{
 assert.throws(()=>extractJson("not json"),/no JSON object/);
 assert.throws(()=>validatePlannerOutput('{"intent":"execute"}'),/invalid intent/);
 assert.throws(()=>validatePlannerOutput({intent:"workflow",steps:[{id:"a",taskType:"system_health_audit",dependsOn:["b"]},{id:"b",taskType:"integration_audit",dependsOn:["a"]}]}),/cycles/);
});
test("structured planner treats unsupported requests as non-executable",()=>{
 const parsed=validatePlannerOutput({intent:"unsupported",reason:"Publishing permission is not implemented."});
 assert.equal(parsed.intent,"unsupported");assert.deepEqual(parsed.steps,[]);
});

test("task routing resolves only to active agents with declared capabilities and permissions",()=>{
 assert.deepEqual(Object.keys(TASK_DEFINITIONS).sort(),["apify_actor_discovery","azad_web_browser_task","integration_audit","provider_health_audit","search_console_report","security_audit","system_health_audit","youtube_analytics_report"]);
 assert.equal(getTaskDefinition("system_health_audit").agentId,"system_health");
 assert.equal(getTaskDefinition("integration_audit").agentId,"integration_api");
 assert.equal(getTaskDefinition("provider_health_audit").agentId,"system_health");assert.equal(getTaskDefinition("youtube_analytics_report").agentId,"analytics");assert.equal(getTaskDefinition("search_console_report").agentId,"analytics");assert.equal(getTaskDefinition("apify_actor_discovery").agentId,"research");
 for(const [type,definition] of Object.entries(TASK_DEFINITIONS).filter(([type])=>type!=="azad_web_browser_task")){
  const agent=AGENT_DEFINITIONS.find(item=>item.id===definition.agentId);
  assert.ok(agent);assert.equal(agent.status,"active");assert.ok(agent.capabilities.includes(definition.requiredCapability));assert.ok(agent.permissions.includes(definition.requiredPermission));assert.ok((definition.requiredPermissions||[definition.requiredPermission]).every(permission=>agent.permissions.includes(permission)));
 }
 assert.throws(()=>getTaskDefinition("youtube_publish"),/Unsupported task type/);
});

test("persistent scheduler covers health, AI providers and integrations without duplicate intervals",()=>{
 assert.deepEqual(SCHEDULED_JOBS.map(job=>job.type),["system_health_audit","provider_health_audit","integration_audit","security_audit"]);
 assert.equal(new Set(SCHEDULED_JOBS.map(job=>job.key)).size,4);
 assert.deepEqual(SCHEDULED_JOBS.map(job=>job.intervalMs),[900000,1800000,3600000,86400000]);
 assert.ok(SCHEDULED_JOBS.every(job=>TASK_DEFINITIONS[job.type]&&job.priority>=1&&job.priority<=100));
});

test("enqueue deduplicates repeated idempotency keys and returns the original task",async()=>{
 const runtime=new AgentRuntime({connectionString:"postgres://localhost/test",logger:{error(){}}});
 runtime.initialized=true;
 const existing={task_id:"existing-task",task_type:"system_health_audit",title:"System health audit",status:"queued",priority:90,assigned_agent:"system_health",attempts:0,idempotency_key:"same-command"};
 const calls=[];
 runtime.pool={query:async(sql,params)=>{calls.push({sql,params});if(sql.includes("INSERT INTO commander_tasks"))return {rowCount:0,rows:[]};if(sql.includes("WHERE idempotency_key=$1"))return {rowCount:1,rows:[existing]};throw Error("Unexpected SQL");}};
 const result=await runtime.enqueue("system_health_audit",{},90,"same-command");
 assert.equal(result.task_id,"existing-task");assert.equal(result.deduplicated,true);assert.equal(calls.length,2);assert.ok(calls[0].sql.includes("ON CONFLICT(idempotency_key)"));
});
test("enqueue validates idempotency key format before database write",async()=>{
 const runtime=new AgentRuntime({connectionString:"postgres://localhost/test"});runtime.initialized=true;let writes=0;runtime.pool={query:async()=>{writes++;return {rowCount:1,rows:[]};}};
 await assert.rejects(()=>runtime.enqueue("system_health_audit",{},90,"bad key"),/safe characters/);assert.equal(writes,0);
});
test("running task cancellation requests cooperative abort through its active controller",async()=>{
 const runtime=new AgentRuntime({connectionString:"postgres://localhost/test"});runtime.initialized=true;
 const controller=new AbortController();runtime.activeControllers.set("running-task",controller);
 runtime.pool={query:async(sql,params)=>{if(sql.includes("status='cancelled'")&&sql.includes("status='queued'"))return {rowCount:0,rows:[]};if(sql.includes("status='cancel_requested'"))return {rowCount:1,rows:[{task_id:"running-task",status:"cancel_requested",title:"System health audit",task_type:"system_health_audit"}]};if(sql.includes("INSERT INTO commander_task_events"))return {rowCount:1,rows:[{event_id:1,task_id:params[0],event_type:params[1],details:JSON.parse(params[2])}]};throw Error("Unexpected SQL");}};
 const result=await runtime.cancelTask("running-task");
 assert.equal(result.status,"cancel_requested");assert.equal(result.cancellation,"cooperative");assert.equal(controller.signal.aborted,true);
});

test("startup recovers dead-letter tasks when their executor becomes available",async()=>{const runtime=new AgentRuntime({connectionString:"postgres://localhost/test",handlers:{security_audit:async()=>({ok:true})},logger:{error(){}}});const calls=[];runtime.pool={query:async(sql,params)=>{calls.push({sql,params});return {rowCount:0,rows:[]};}};const result=await runtime.initialize();assert.equal(result.activeAgents,8);const recovery=calls.find(x=>x.sql.includes("Recovered automatically after executor became available."));assert.ok(recovery);assert.deepEqual(recovery.params[0],["security_audit"]);assert.equal(runtime.initialized,true);});

test("browser agent remains planned until worker verification then becomes queue-eligible",async()=>{
 const {AGENT_DEFINITIONS}=require("../lib/agent-runtime");
 const runtime=new AgentRuntime({connectionString:"postgres://localhost/test",handlers:{azad_web_browser_task:async()=>({ok:true})}});
 runtime.pool={query:async(sql,params)=>({rowCount:1,rows:[]})};
 assert.equal(AGENT_DEFINITIONS.find(a=>a.id==="azad_web_agent").status,"planned");
 assert.throws(()=>getTaskDefinition("azad_web_browser_task"),/No active agent/);
 try{
  const result=await runtime.setWebAgentOperational(true);
  assert.equal(result.status,"active");
  assert.equal(getTaskDefinition("azad_web_browser_task").agentId,"azad_web_agent");
  assert.ok(AGENT_DEFINITIONS.find(a=>a.id==="azad_web_agent").permissions.includes("web:public_read"));
  const activeStatus=await runtime.getStatus();assert.ok(activeStatus.supportedTaskTypes.includes("azad_web_browser_task"));
 }finally{
  await runtime.setWebAgentOperational(false);
 }
 assert.equal(AGENT_DEFINITIONS.find(a=>a.id==="azad_web_agent").status,"planned");
 const inactiveStatus=await runtime.getStatus();assert.ok(!inactiveStatus.supportedTaskTypes.includes("azad_web_browser_task"));
});

test("AI planner exposes browser research only behind verified-worker and public-read-only policy",()=>{
 const {PLANNER_SYSTEM_PROMPT,validatePlannerOutput}=require("../lib/ai-planner");
 assert.match(PLANNER_SYSTEM_PROMPT,/azad_web_browser_task/);
 assert.match(PLANNER_SYSTEM_PROMPT,/Never invent a URL/);
 assert.match(PLANNER_SYSTEM_PROMPT,/public read-only research/);
 assert.throws(()=>validatePlannerOutput({intent:"workflow",steps:[{id:"web",taskType:"azad_web_browser_task",payload:{url:"https://example.com",goal:"Extract headings"}}]}),/No active agent/);
});

test("agent health updates are validated, timestamped and persisted without marking planned agents operational",async()=>{
 const runtime=new AgentRuntime({connectionString:"postgres://localhost/test",logger:{error(){}}});
 runtime.initialized=true;
 let captured;
 runtime.pool={query:async(sql,params)=>{captured={sql,params};if(params[0]==="missing")return {rowCount:0,rows:[]};return {rowCount:1,rows:[{agent_id:params[0],health_status:params[1],last_health_check:"2027-01-02T00:00:00.000Z",last_error:params[2]}]};}};
 const result=await runtime.updateAgentHealth("web_research","healthy");
 assert.equal(result.agent_id,"web_research");
 assert.equal(result.health_status,"healthy");
 assert.match(captured.sql,/last_health_check=NOW\(\)/);
 assert.deepEqual(captured.params,["web_research","healthy",null]);
 await assert.rejects(()=>runtime.updateAgentHealth("web_research","operational"),/Invalid agent health status/);
 await assert.rejects(()=>runtime.updateAgentHealth("missing","degraded"),/Agent not found/);
});

test("worker runtime supports bounded concurrent task claims",async()=>{
 const runtime=new AgentRuntime({connectionString:"postgres://localhost/test",maxConcurrency:2,logger:{error(){}}});
 runtime.initialized=true;runtime.running=true;
 let claims=0,activeClaims=0,maxActive=0;
 runtime.claim=async()=>{claims++;activeClaims++;maxActive=Math.max(maxActive,activeClaims);await Promise.resolve();activeClaims--;return null;};
 await Promise.all([runtime.processOne(),runtime.processOne(),runtime.processOne()]);
 assert.equal(runtime.maxConcurrency,2);
 assert.equal(claims,2);
 assert.equal(maxActive,2);
 assert.equal(runtime.activeExecutions,0);
 runtime.running=false;
});
test("worker concurrency is capped to a safe range",()=>{
 const low=new AgentRuntime({connectionString:"postgres://localhost/test",maxConcurrency:0});
 const high=new AgentRuntime({connectionString:"postgres://localhost/test",maxConcurrency:99});
 assert.equal(low.maxConcurrency,2);
 assert.equal(high.maxConcurrency,4);
});

test("agent execution history is scoped to one agent and limits are bounded",async()=>{
 const runtime=new AgentRuntime({connectionString:"postgres://localhost/test",logger:{error(){}}});
 runtime.initialized=true;let captured;
 runtime.pool={query:async(sql,params)=>{captured={sql,params};return {rows:[{run_id:"run-1",agent_id:params[0],status:"completed"}]};}};
 const rows=await runtime.listAgentRuns("web_research",500);
 assert.equal(rows[0].agent_id,"web_research");
 assert.match(captured.sql,/WHERE r.agent_id=\$1/);
 assert.deepEqual(captured.params,["web_research",100]);
 await assert.rejects(()=>runtime.listAgentRuns(""),/Agent ID is required/);
});

test("workflow status aggregates persisted step states and rejects unknown IDs",async()=>{
 const runtime=Object.create(AgentRuntime.prototype);
 runtime.initialized=true;
 const rows=[
  {task_id:"t1",task_type:"system_health_audit",title:"Health",status:"completed",step_id:"health"},
  {task_id:"t2",task_type:"integration_audit",title:"Integrations",status:"running",step_id:"integrations"}
 ];
 runtime.pool={query:async(sql,params)=>{assert.match(sql,/workflowId/);assert.deepEqual(params,["123e4567-e89b-12d3-a456-426614174000"]);return {rows,rowCount:rows.length};}};
 const workflow=await runtime.getWorkflow("123e4567-e89b-12d3-a456-426614174000");
 assert.equal(workflow.status,"running");
 assert.equal(workflow.total,2);
 assert.equal(workflow.counts.completed,1);
 assert.equal(workflow.counts.running,1);
 assert.deepEqual(workflow.tasks.map(x=>x.step_id),["health","integrations"]);
 await assert.rejects(()=>runtime.getWorkflow("bad"),/valid workflow ID/);
});

test("analytics aggregates persisted task and agent metrics with bounded windows",async()=>{
 const runtime=Object.create(AgentRuntime.prototype);runtime.initialized=true;
 const calls=[];
 runtime.pool={query:async(sql,params)=>{calls.push({sql,params});if(sql.includes("FROM commander_tasks WHERE created_at"))return {rows:[{status:"completed",count:3,avg_duration_ms:"1200",attempts:3},{status:"failed",count:1,avg_duration_ms:"0",attempts:2}]};if(sql.includes("FROM commander_agents GROUP BY"))return {rows:[{status:"active",health_status:"healthy",count:2},{status:"planned",health_status:"unknown",count:24}]};return {rows:[{task_id:"task-1",status:"completed"}]};}};
 const data=await runtime.getAnalytics(9999);
 assert.equal(data.windowHours,720);
 assert.equal(data.tasks.total,4);
 assert.equal(data.tasks.byStatus.completed,3);
 assert.equal(data.tasks.attempts,5);
 assert.equal(data.tasks.averageDurationMs,1200);
 assert.equal(data.agents.total,26);
 assert.equal(data.agents.health.healthy,2);
 assert.equal(data.recent.length,1);
 assert.deepEqual(calls[0].params,[720]);
});

test("workflow reports partial completion and blocked dependency steps",async()=>{
 const runtime=Object.create(AgentRuntime.prototype);runtime.initialized=true;
 const workflowId="123e4567-e89b-12d3-a456-426614174000";
 const rows=[
  {task_id:"t1",status:"completed",step_id:"first",dependency_failed:false},
  {task_id:"t2",status:"failed",step_id:"second",dependency_failed:false},
  {task_id:"t3",status:"queued",step_id:"third",dependency_failed:true}
 ];
 runtime.pool={query:async(sql,params)=>{assert.match(sql,/dependency_failed|EXISTS/);assert.deepEqual(params,[workflowId]);return {rows,rowCount:rows.length};}};
 const workflow=await runtime.getWorkflow(workflowId);
 assert.equal(workflow.status,"blocked");
 assert.equal(workflow.counts.completed,1);
 assert.equal(workflow.counts.failed,1);
 assert.equal(workflow.counts.blocked,1);
});
test("workflow reports partial completion when terminal steps include successes and failures",async()=>{
 const runtime=Object.create(AgentRuntime.prototype);runtime.initialized=true;
 runtime.pool={query:async()=>({rows:[{task_id:"a",status:"completed",dependency_failed:false},{task_id:"b",status:"failed",dependency_failed:false}],rowCount:2})};
 const workflow=await runtime.getWorkflow("123e4567-e89b-12d3-a456-426614174000");
 assert.equal(workflow.status,"partially_completed");
});

test("persistent task events are ordered and query limits are bounded",async()=>{
 const runtime=Object.create(AgentRuntime.prototype);runtime.initialized=true;let queryArgs;
 runtime.pool={query:async(sql,args)=>{queryArgs={sql,args};return {rows:[{event_id:1,event_type:"queued"},{event_id:2,event_type:"running"}]};}};
 const events=await runtime.listTaskEvents("task-123",999);
 assert.equal(events.length,2);assert.equal(queryArgs.args[0],"task-123");assert.equal(queryArgs.args[1],250);assert.match(queryArgs.sql,/ORDER BY event_id ASC/);
});
test("recordTaskEvent validates required fields and persists structured details",async()=>{
 const runtime=Object.create(AgentRuntime.prototype);runtime.initialized=true;let saved;
 runtime.pool={query:async(sql,args)=>{saved={sql,args};return {rows:[{event_id:7,task_id:args[0],event_type:args[1],details:JSON.parse(args[2])}]};}};
 const event=await runtime.recordTaskEvent("task-123","queued",{priority:80});
 assert.equal(event.event_type,"queued");assert.deepEqual(JSON.parse(saved.args[2]),{priority:80});
 await assert.rejects(()=>runtime.recordTaskEvent("","queued"),/Valid task ID/);
});

test("event details redact credentials and bound nested payloads",()=>{const safe=sanitizeEventDetails({access_token:"secret-value",nested:{password:"pw",message:"Authorization: Bearer abc123 api_key=xyz"},items:Array.from({length:60},(_,i)=>i)});assert.equal(safe.access_token,"[REDACTED]");assert.equal(safe.nested.password,"[REDACTED]");assert.equal(safe.nested.message,"Authorization: [REDACTED] [REDACTED] api_key=[REDACTED]");assert.equal(safe.items.length,50);});

test("API-created tasks retain owner identity and owner-scoped lookup",async()=>{
 const runtime=Object.create(AgentRuntime.prototype);runtime.initialized=true;let insertParams,lookupParams;
 runtime.pool={query:async(sql,params)=>{
  if(sql.includes("INSERT INTO commander_tasks(")){insertParams=params;return {rowCount:1,rows:[{task_id:params[0],task_type:params[1],title:params[2],status:"queued",priority:params[4],assigned_agent:params[5]}]};}
  if(sql.includes("INSERT INTO commander_task_events"))return {rows:[{}]};
  if(sql.includes("WHERE task_id=$1 AND owner_id=$2")){lookupParams=params;return {rows:params[1]==="owner@example.com"?[{task_id:params[0],owner_id:params[1]}]:[]};}
  throw Error("Unexpected SQL "+sql);
 }};
 const task=await runtime.enqueue("system_health_audit",{trigger:"api"},50,null,"owner@example.com");
 assert.equal(task.status,"queued");assert.equal(insertParams[7],"owner@example.com");
 assert.equal((await runtime.getTaskForOwner(task.task_id,"owner@example.com")).task_id,task.task_id);
 assert.equal(await runtime.getTaskForOwner(task.task_id,"other@example.com"),null);
 assert.deepEqual(lookupParams,[task.task_id,"other@example.com"]);
});

test("persistent schedules validate, scope to owner and support deletion",async()=>{
 const runtime=Object.create(AgentRuntime.prototype);runtime.initialized=true;let paramsSeen;
 runtime.pool={query:async(sql,params)=>{paramsSeen=params;if(sql.startsWith("INSERT INTO commander_schedules"))return {rows:[{schedule_id:params[0],owner_id:params[1],task_type:params[2],interval_minutes:params[6]}]};if(sql.includes("FROM commander_schedules WHERE owner_id"))return {rows:[{schedule_id:"123e4567-e89b-42d3-a456-426614174000",owner_id:params[0]}]};if(sql.startsWith("DELETE FROM commander_schedules"))return {rowCount:params[1]==="owner@example.com"?1:0};throw Error("Unexpected SQL "+sql);}};
 const schedule=await runtime.createSchedule("owner@example.com","system_health_audit",{trigger:"test"},new Date(Date.now()+120000).toISOString(),60,70);
 assert.equal(schedule.interval_minutes,60);assert.equal(paramsSeen[1],"owner@example.com");
 assert.equal((await runtime.listSchedulesForOwner("owner@example.com")).length,1);
 assert.equal(await runtime.deleteScheduleForOwner("owner@example.com","123e4567-e89b-42d3-a456-426614174000"),true);
 assert.deepEqual(paramsSeen,["123e4567-e89b-42d3-a456-426614174000","owner@example.com"]);
});
test("schedule creation rejects invalid owner, past dates and unsafe recurrence intervals",async()=>{
 const runtime=Object.create(AgentRuntime.prototype);runtime.initialized=true;runtime.pool={query:async()=>({rows:[]})};
 await assert.rejects(()=>runtime.createSchedule("bad","system_health_audit",{},new Date(Date.now()+120000).toISOString()),/owner/);
 await assert.rejects(()=>runtime.createSchedule("owner@example.com","system_health_audit",{},new Date(Date.now()-120000).toISOString()),/runAt/);
 await assert.rejects(()=>runtime.createSchedule("owner@example.com","system_health_audit",{},new Date(Date.now()+120000).toISOString(),2),/interval/);
});

test("schedule payloads reject secret-like fields and excessive nesting",async()=>{
 const runtime=Object.create(AgentRuntime.prototype);runtime.initialized=true;runtime.pool={query:async()=>({rows:[]})};
 const runAt=new Date(Date.now()+120000).toISOString();
 await assert.rejects(()=>runtime.createSchedule("owner@example.com","system_health_audit",{apiKey:"do-not-store"},runAt),/Sensitive credentials/);
 await assert.rejects(()=>runtime.createSchedule("owner@example.com","system_health_audit",{deep:{a:{b:{c:{d:{e:{f:{g:"x"}}}}}}}},runAt),/nesting/);
});
