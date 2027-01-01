async function load(){
  const health=document.getElementById('health');
  const updated=document.getElementById('updated');
  const summary=document.getElementById('summary');
  const modules=document.getElementById('modules');
  const integrations=document.getElementById('integrations');
  const dot=document.querySelector('.dot');
  const setText=(node,value)=>{if(node)node.textContent=value;};
  try{
    const response=await fetch('/api/status',{headers:{Accept:'application/json'},cache:'no-store'});
    if(!response.ok)throw new Error('Status API returned HTTP '+response.status);
    const data=await response.json();
    if(!data||!Array.isArray(data.modules)||!Array.isArray(data.integrations)||!data.summary)throw new Error('Status API response is incomplete');
    setText(health,'Service online');
    if(dot)dot.style.background='#83c59b';
    setText(updated,'Updated '+new Date(data.timestamp||Date.now()).toLocaleString());
    setText(summary,(Number(data.summary.configured)||0)+' of '+(Number(data.summary.total)||data.integrations.length)+' integrations configured');
    if(modules)modules.innerHTML=data.modules.map(m=>'<article class="module"><div class="tag">'+escapeHtml(String(m.status||'pending').replaceAll('_',' '))+'</div><h3>'+escapeHtml(m.name||'Module')+'</h3><p>'+escapeHtml(m.description||'')+'</p></article>').join('');
    if(integrations)integrations.innerHTML=data.integrations.map(i=>'<article class="integration"><div><strong>'+escapeHtml(i.name||'Integration')+'</strong><p>'+escapeHtml(i.provider||'')+'</p></div><span class="pill '+(i.status==='credentials_present'?'ready':'pending')+'">'+(i.status==='credentials_present'?'Credentials present':'Needs setup')+'</span><a href="'+safeUrl(i.docs)+'" target="_blank" rel="noopener noreferrer">Setup guide ↗</a></article>').join('');
  }catch(error){
    setText(health,'Service unavailable');
    setText(updated,error&&error.message?error.message:'Unable to load service status');
    if(dot)dot.style.background='#d18b72';
    if(modules)modules.innerHTML='<p class="notice">Command modules could not be loaded. Refresh the page to retry.</p>';
    if(integrations)integrations.innerHTML='';
    setText(summary,'Status check failed');
  }
}
function escapeHtml(value){
  return value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function safeUrl(value){
  try{const url=new URL(value);return url.protocol==='https:'?escapeHtml(url.href):'#';}catch{return '#';}
}

async function loadGoogleAccount(){
  const status=document.getElementById('google-account-status');
  const connect=document.getElementById('google-connect');
  const disconnect=document.getElementById('google-disconnect');
  if(!status)return;
  try{
    const response=await fetch('/api/account/google',{cache:'no-store'});
    const data=await response.json();
    if(!data.configured){status.textContent='Google OAuth credentials are not configured in the server environment.';if(connect)connect.setAttribute('aria-disabled','true');if(connect)connect.classList.add('disabled');return;}
    if(data.authenticated&&data.connected){status.textContent='Google account connected. Analytics session active.';if(connect)connect.hidden=true;if(disconnect)disconnect.hidden=false;enableAnalytics(true);}
    else{status.textContent='Not connected. Authorize Google to link your account.';if(connect)connect.hidden=false;if(disconnect)disconnect.hidden=true;enableAnalytics(false);}
  }catch{status.textContent='Unable to check Google account connection.';}
  if(disconnect)disconnect.addEventListener('click',async()=>{disconnect.disabled=true;try{await fetch('/api/account/google/disconnect',{method:'POST'});await loadGoogleAccount();}finally{disconnect.disabled=false;}},{once:true});
}

function enableAnalytics(enabled){
  ['youtube-analytics-load','search-console-sites-load','search-console-query'].forEach(id=>{const node=document.getElementById(id);if(node)node.disabled=!enabled;});
}
function reportTable(containerId,headers,rows){
  const node=document.getElementById(containerId);if(!node)return;
  if(!rows||!rows.length){node.textContent='No report rows returned for this date range.';return;}
  const head='<thead><tr>'+headers.map(x=>'<th>'+escapeHtml(String(x))+'</th>').join('')+'</tr></thead>';
  const body='<tbody>'+rows.map(row=>'<tr>'+row.map(value=>'<td>'+escapeHtml(String(value??''))+'</td>').join('')+'</tr>').join('')+'</tbody>';
  node.innerHTML='<table>'+head+body+'</table>';
}
async function loadYoutubeAnalytics(){
  const status=document.getElementById('analytics-status');if(status)status.textContent='Loading YouTube Analytics…';
  try{
    const response=await fetch('/api/analytics/youtube',{cache:'no-store'});const data=await response.json();
    if(!response.ok)throw new Error(data.error||'YouTube Analytics request failed');
    reportTable('youtube-analytics-results',data.columnHeaders.map(x=>x.name),data.rows);
    if(status)status.textContent='YouTube Analytics · '+data.startDate+' to '+data.endDate;
  }catch(error){if(status)status.textContent=error.message;}
}
async function loadSearchConsoleSites(){
  const status=document.getElementById('analytics-status');if(status)status.textContent='Loading Search Console properties…';
  try{
    const response=await fetch('/api/analytics/search-console/sites',{cache:'no-store'});const data=await response.json();
    if(!response.ok)throw new Error(data.error||'Search Console sites request failed');
    const select=document.getElementById('search-console-site');
    if(select){select.innerHTML='';data.sites.forEach(site=>{const option=document.createElement('option');option.value=site.siteUrl;option.textContent=site.siteUrl+' · '+site.permissionLevel;select.appendChild(option);});}
    if(status)status.textContent=data.sites.length+' Search Console properties found.';
  }catch(error){if(status)status.textContent=error.message;}
}
async function loadSearchConsoleQueries(){
  const status=document.getElementById('analytics-status');const select=document.getElementById('search-console-site');
  if(!select||!select.value){if(status)status.textContent='Select a Search Console property first.';return;}
  if(status)status.textContent='Loading Search Console queries…';
  try{
    const response=await fetch('/api/analytics/search-console/query',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({siteUrl:select.value})});
    const data=await response.json();if(!response.ok)throw new Error(data.error||'Search Console query failed');
    reportTable('search-console-results',['Query','Clicks','Impressions','CTR','Position'],data.rows.map(row=>[row.keys?.[0],row.clicks,row.impressions,(Number(row.ctr||0)*100).toFixed(2)+'%',Number(row.position||0).toFixed(1)]));
    if(status)status.textContent='Search Console · '+data.siteUrl+' · '+data.startDate+' to '+data.endDate;
  }catch(error){if(status)status.textContent=error.message;}
}

const youtubeLoad=document.getElementById('youtube-analytics-load');if(youtubeLoad)youtubeLoad.addEventListener('click',loadYoutubeAnalytics);
const sitesLoad=document.getElementById('search-console-sites-load');if(sitesLoad)sitesLoad.addEventListener('click',loadSearchConsoleSites);
const queriesLoad=document.getElementById('search-console-query');if(queriesLoad)queriesLoad.addEventListener('click',loadSearchConsoleQueries);
enableAnalytics(false);
const query=new URLSearchParams(location.search);
if(query.has('google')){const n=document.getElementById('google-account-status');if(n)n.textContent=query.get('google')==='connected'?'Google account connected successfully.':query.get('google')==='denied'?'Google authorization was cancelled.':'Google connection failed. Check OAuth configuration and API permissions.';history.replaceState({},'',location.pathname);}
load();
loadGoogleAccount();
