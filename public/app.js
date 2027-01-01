async function load(){
  const health=document.querySelector('#health');
  const modules=document.querySelector('#modules');
  const integrations=document.querySelector('#integrations');
  try{
    const response=await fetch('/api/status',{headers:{Accept:'application/json'}});
    if(!response.ok)throw new Error('HTTP '+response.status);
    const data=await response.json();
    health.textContent='Service online';
    document.querySelector('.dot').style.background='#83c59b';
    document.querySelector('#updated').textContent='Updated '+new Date(data.timestamp).toLocaleString();
    document.querySelector('#summary').textContent=data.summary.configured+' of '+data.summary.total+' integrations configured';
    modules.innerHTML=data.modules.map(m=>'<article class="module"><div class="tag">'+m.status.replaceAll('_',' ')+'</div><h3>'+m.name+'</h3><p>'+m.description+'</p></article>').join('');
    integrations.innerHTML=data.integrations.map(i=>'<article class="integration"><div><strong>'+i.name+'</strong><p>'+i.provider+'</p></div><span class="pill '+(i.status==='credentials_present'?'ready':'pending')+'">'+(i.status==='credentials_present'?'Credentials present':'Needs setup')+'</span><a href="'+i.docs+'" target="_blank" rel="noopener noreferrer">Setup guide ↗</a></article>').join('');
  }catch(error){health.textContent='Service unavailable';document.querySelector('#updated').textContent=error.message}
}
load();
