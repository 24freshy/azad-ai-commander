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
load();
