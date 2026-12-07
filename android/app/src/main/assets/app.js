const STORAGE_KEY = "promptvault.prompts.v1";
const CATEGORIES = ["AI Instructions","Writing","Coding","Research","Learning","Business","Image Generation","Other"];
const COMMUNITY_CSV_URL = "https://raw.githubusercontent.com/f/prompts.chat/main/prompts.csv";
const COMMUNITY_PAGE_SIZE = 30;
const $ = (id) => document.getElementById(id);
let prompts = loadPrompts();
let activeFilter = "all";
let toastTimer;
let communityPrompts = [];
let communityLoaded = false;
let communityLoading = false;
let communityVisible = COMMUNITY_PAGE_SIZE;
let selectedCommunity = new Set();

function loadPrompts(){
  try { const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); return Array.isArray(saved) ? saved : []; }
  catch { return []; }
}
function savePrompts(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(prompts)); syncPromptsWithAndroid(); }
function syncPromptsWithAndroid(){
  if(window.AndroidBridge && typeof AndroidBridge.syncPrompts==="function"){
    try { AndroidBridge.syncPrompts(JSON.stringify(prompts)); } catch(error) { console.warn("Prompt sync failed",error); }
  }
}
function escapeHTML(value=""){
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function showToast(message){
  const toast=$("toast"); toast.textContent=message; toast.classList.add("show");
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>toast.classList.remove("show"),2600);
}
function niceDate(value){
  if(!value) return "Just now";
  const date=new Date(value); if(Number.isNaN(date.getTime())) return "Just now";
  return date.toLocaleDateString(undefined,{month:"short",day:"numeric"});
}
function renderCategories(){
  $("categoryList").innerHTML = CATEGORIES.map(cat => {
    const count=prompts.filter(p=>p.category===cat).length;
    return '<button class="nav-item '+(activeFilter===cat?"active":"")+'" data-filter="'+escapeHTML(cat)+'"><span>◇</span>'+escapeHTML(cat)+'<span class="nav-count">'+count+'</span></button>';
  }).join("");
}
function updateNav(){
  document.querySelectorAll(".nav-item[data-filter]").forEach(n=>n.classList.toggle("active",n.dataset.filter===activeFilter));
}
function render(){
  renderCategories();
  updateNav();
  if(activeFilter==="community"){ renderCommunity(); return; }
  $("communityNotice").hidden=true;
  $("communityActions").hidden=true;
  $("searchInput").placeholder="Search prompts, content or tags…";
  const favorites=prompts.filter(p=>p.favorite).length;
  $("allCount").textContent=prompts.length;
  $("statTotal").textContent=prompts.length;
  $("statFavorites").textContent=favorites;
  $("statCategories").textContent=new Set(prompts.map(p=>p.category)).size;
  const names={all:"All prompts",favorites:"Favorites"};
  const title=names[activeFilter]||activeFilter;
  $("pageTitle").textContent=title; $("currentView").textContent=title;
  $("listHeading").textContent=activeFilter==="favorites"?"Your favorites":activeFilter==="all"?"Your prompts":activeFilter;
  const query=$("searchInput").value.trim().toLowerCase();
  let shown=prompts.filter(p=>{
    const matchesFilter=activeFilter==="all" || (activeFilter==="favorites"?p.favorite:p.category===activeFilter);
    const haystack=[p.title,p.content,p.category,...(p.tags||[])].join(" ").toLowerCase();
    return matchesFilter && haystack.includes(query);
  });
  const sort=$("sortSelect").value;
  shown.sort((a,b)=>sort==="az"?a.title.localeCompare(b.title):sort==="created"?new Date(b.createdAt)-new Date(a.createdAt):new Date(b.updatedAt)-new Date(a.updatedAt));
  $("resultCount").textContent=shown.length+" "+(shown.length===1?"item":"items");
  if(!shown.length){
    const hasAny=prompts.length>0;
    $("promptGrid").innerHTML='<div class="empty-state"><div class="empty-icon">✧</div><h3>'+(query?"No matching prompts":hasAny?"Nothing here yet":"Your prompt library starts here")+'</h3><p>'+(query?"Try another search term.":hasAny?"Save a prompt in this category or choose another view.":"Add your first prompt and keep your best AI instructions in one place.")+'</p>'+(!query&&(!hasAny||activeFilter!=="all")?'<button class="primary-button" id="emptyAddBtn">＋ Add a prompt</button>':"")+'</div>';
    const btn=$("emptyAddBtn"); if(btn) btn.addEventListener("click",()=>openModal());
    return;
  }
  $("promptGrid").innerHTML=shown.map(p=>(
    '<article class="prompt-card"><div class="card-top"><span class="category-pill">'+escapeHTML(p.category)+'</span><div class="card-actions">'+
    '<button class="mini-action '+(p.favorite?"favorite":"")+'" data-action="favorite" data-id="'+escapeHTML(p.id)+'" title="Toggle favorite" aria-label="Toggle favorite">'+(p.favorite?"★":"☆")+'</button>'+
    '<button class="mini-action" data-action="edit" data-id="'+escapeHTML(p.id)+'" title="Edit" aria-label="Edit prompt">✎</button>'+
    '<button class="mini-action" data-action="delete" data-id="'+escapeHTML(p.id)+'" title="Delete" aria-label="Delete prompt">⌫</button></div></div>'+
    '<h3>'+escapeHTML(p.title)+'</h3><p class="prompt-preview">'+escapeHTML(p.content)+'</p>'+
    '<div class="tag-row">'+(p.tags||[]).slice(0,4).map(t=>'<span class="tag">#'+escapeHTML(t)+'</span>').join("")+'</div>'+
    '<div class="card-bottom"><span class="updated-label">Updated '+niceDate(p.updatedAt)+'</span><button class="copy-button" data-action="copy" data-id="'+escapeHTML(p.id)+'">▣ Copy prompt</button></div></article>'
  )).join("");
}
function parseCSV(text){
  const rows=[]; let row=[]; let field=""; let quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quoted){
      if(ch==='"' && text[i+1]==='"'){field+='"';i++;}
      else if(ch==='"') quoted=false;
      else field+=ch;
    }else{
      if(ch==='"' && field.length===0) quoted=true;
      else if(ch===","){row.push(field);field="";}
      else if(ch==="\n"){row.push(field);rows.push(row);row=[];field="";}
      else if(ch!=="\r") field+=ch;
    }
  }
  if(field.length||row.length){row.push(field);rows.push(row);}
  if(!rows.length) return [];
  const headers=rows.shift().map(h=>h.trim().toLowerCase());
  return rows.filter(r=>r.some(v=>v.trim())).map((r,index)=>{
    const item={}; headers.forEach((h,i)=>item[h]=r[i]||"");
    return {index,title:item.act||("Community prompt "+(index+1)),content:item.prompt||"",forDevs:String(item.for_devs||"").toLowerCase()==="true",type:item.type||"TEXT",contributor:item.contributor||""};
  }).filter(p=>p.content.trim());
}
async function loadCommunity(){
  if(communityLoading) return;
  communityLoading=true;
  $("loadCommunityBtn").disabled=true;
  $("loadCommunityBtn").textContent="Loading…";
  $("promptGrid").innerHTML='<div class="community-loading">Downloading the community CSV…<br><small>This is loaded directly from GitHub and is not saved to your personal library.</small></div>';
  try{
    const response=await fetch(COMMUNITY_CSV_URL,{cache:"no-store"});
    if(!response.ok) throw new Error("Download failed ("+response.status+")");
    const csv=await response.text();
    const parsed=parseCSV(csv);
    if(!parsed.length) throw new Error("No prompt rows were found in the CSV.");
    communityPrompts=parsed;
    communityLoaded=true;
    communityVisible=COMMUNITY_PAGE_SIZE;
    selectedCommunity.clear();
    $("communityCount").textContent=parsed.length.toLocaleString();
    showToast("Loaded "+parsed.length.toLocaleString()+" community prompts.");
  }catch(error){
    $("promptGrid").innerHTML='<div class="empty-state"><div class="empty-icon">!</div><h3>Could not load community prompts</h3><p>'+escapeHTML(error.message||"Check your internet connection and try again.")+'</p><button class="primary-button" id="retryCommunityBtn">Try again</button></div>';
    const retry=$("retryCommunityBtn"); if(retry) retry.addEventListener("click",loadCommunity);
  }finally{
    communityLoading=false;
    $("loadCommunityBtn").disabled=false;
    $("loadCommunityBtn").textContent=communityLoaded?"Refresh community dataset":"Load community prompts";
    if(communityLoaded) renderCommunity();
  }
}
function communityToPrompt(item){
  const now=new Date().toISOString();
  const category=item.forDevs?"Coding":"AI Instructions";
  const tags=["community","prompts.chat",String(item.type||"TEXT").toLowerCase()];
  if(item.forDevs) tags.push("for-developers");
  return {id:"community-"+Date.now()+"-"+Math.random().toString(36).slice(2),title:item.title.slice(0,80),category,content:item.content,tags,favorite:false,createdAt:now,updatedAt:now};
}
function renderCommunity(){
  $("communityNotice").hidden=false;
  $("communityActions").hidden=false;
  $("searchInput").placeholder="Search  community prompts…";
  $("pageTitle").textContent="Community library";
  $("currentView").textContent="Community library";
  $("listHeading").textContent="prompts.chat community prompts";
  $("statTotal").textContent=prompts.length;
  $("statFavorites").textContent=prompts.filter(p=>p.favorite).length;
  $("statCategories").textContent=new Set(prompts.map(p=>p.category)).size;
  $("allCount").textContent=prompts.length;
  $("communityCount").textContent=communityLoaded?communityPrompts.length.toLocaleString():"CSV";
  $("loadCommunityBtn").textContent=communityLoaded?"Refresh community dataset":"Load community prompts";
  $("loadCommunityBtn").disabled=communityLoading;
  if(!communityLoaded){
    $("resultCount").textContent="Not loaded";
    $("communityActions").hidden=true;
    $("promptGrid").innerHTML='<div class="empty-state"><div class="empty-icon">🌐</div><h3>Explore community prompts</h3><p>Load the public prompts.chat collection to search, preview, copy, or import prompts you choose.</p><button class="primary-button" id="startCommunityBtn">Load community prompts</button></div>';
    const start=$("startCommunityBtn"); if(start) start.addEventListener("click",loadCommunity);
    return;
  }
  const query=$("searchInput").value.trim().toLowerCase();
  let shown=communityPrompts.filter(p=>[p.title,p.content,p.type,p.contributor,p.forDevs?"developer":"general"].join(" ").toLowerCase().includes(query));
  const sort=$("sortSelect").value;
  if(sort==="az") shown.sort((a,b)=>a.title.localeCompare(b.title));
  else if(sort==="created") shown.reverse();
  const total=shown.length;
  shown=shown.slice(0,communityVisible);
  $("resultCount").textContent=total.toLocaleString()+" prompts";
  $("communityNotice").querySelector("span").textContent=communityPrompts.length.toLocaleString()+" prompts · prompts.chat · fetched from GitHub · not stored in your personal library";
  $("importSelectedBtn").textContent="Import selected ("+selectedCommunity.size+")";
  $("importSelectedBtn").disabled=selectedCommunity.size===0;
  $("promptGrid").innerHTML=shown.map(p=>{
    const checked=selectedCommunity.has(p.index)?" checked":"";
    return '<article class="prompt-card community-card">'+
      '<input class="community-select" type="checkbox" data-community-select="'+p.index+'" aria-label="Select '+escapeHTML(p.title)+'"'+checked+'>'+
      '<div class="card-top"><span class="category-pill">'+escapeHTML(p.type)+(p.forDevs?" · FOR DEVS":"")+'</span><span class="updated-label">Community</span></div>'+
      '<h3>'+escapeHTML(p.title)+'</h3>'+
      '<details><summary class="prompt-preview">Preview full prompt</summary><p class="prompt-preview community-full">'+escapeHTML(p.content)+'</p></details>'+
      '<div class="community-meta">Contributor: '+escapeHTML(p.contributor||"Not specified")+'</div>'+
      '<div class="community-bottom"><button class="copy-button" data-community-action="copy" data-index="'+p.index+'">Copy</button><button class="copy-button" data-community-action="import" data-index="'+p.index+'">＋ Add to my library</button></div>'+
    '</article>';
  }).join("")+(total>shown.length?'<div class="load-more-wrap"><button class="secondary-button" id="loadMoreCommunityBtn">Load more ('+(total-shown.length).toLocaleString()+' remaining)</button></div>':"");
  const more=$("loadMoreCommunityBtn"); if(more) more.addEventListener("click",()=>{communityVisible+=COMMUNITY_PAGE_SIZE;renderCommunity();});
}
function importCommunityItems(items){
  let added=0,duplicates=0;
  for(const item of items){
    const exists=prompts.some(p=>p.title.trim().toLowerCase()===item.title.trim().toLowerCase()&&p.content.trim()===item.content.trim());
    if(exists){duplicates++;continue;}
    prompts.unshift(communityToPrompt(item));added++;
  }
  if(added){savePrompts();renderCategories();}
  selectedCommunity.clear();
  renderCommunity();
  showToast(added+" imported"+(duplicates?", "+duplicates+" duplicate(s) skipped":"")+".");
}
function openModal(prompt=null){
  $("promptForm").reset();
  $("promptId").value=prompt?.id||"";
  $("promptTitle").value=prompt?.title||"";
  $("promptCategory").value=prompt?.category||"AI Instructions";
  $("promptTags").value=(prompt?.tags||[]).join(", ");
  $("promptContent").value=prompt?.content||"";
  $("modalTitle").textContent=prompt?"Edit prompt":"Create a prompt";
  $("modalBackdrop").hidden=false;
  setTimeout(()=>$("promptTitle").focus(),50);
}
function closeModal(){ $("modalBackdrop").hidden=true; }
function addPrompt(data){
  const now=new Date().toISOString();
  prompts.unshift({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),...data,favorite:false,createdAt:now,updatedAt:now});
  savePrompts(); render(); showToast("Prompt saved.");
}
function handleForm(event){
  event.preventDefault();
  const id=$("promptId").value;
  const data={title:$("promptTitle").value.trim(),category:$("promptCategory").value,content:$("promptContent").value.trim(),tags:$("promptTags").value.split(",").map(t=>t.trim()).filter(Boolean).slice(0,10)};
  if(!data.title||!data.content){showToast("Add a name and prompt text first.");return;}
  if(id){
    const p=prompts.find(item=>item.id===id);
    if(p){Object.assign(p,data,{updatedAt:new Date().toISOString()});}
    showToast("Prompt updated.");
  }else addPrompt(data);
  savePrompts(); render(); closeModal();
}
async function copyText(text){
  try{await navigator.clipboard.writeText(text);showToast("Copied to clipboard!");}
  catch{
    const area=document.createElement("textarea");area.value=text;document.body.appendChild(area);area.select();
    const ok=document.execCommand("copy");area.remove();showToast(ok?"Copied to clipboard!":"Copy failed — select and copy manually.");
  }
}
async function copyPrompt(id){
  const p=prompts.find(item=>item.id===id);if(!p)return;
  if(window.AndroidBridge&&typeof AndroidBridge.copyText==="function"){AndroidBridge.copyText(p.content);showToast("Copied to clipboard!");return;}
  copyText(p.content);
}
function handleCardAction(event){
  const btn=event.target.closest("[data-action]");if(!btn)return;
  const {action,id}=btn.dataset;const p=prompts.find(item=>item.id===id);if(!p)return;
  if(action==="copy")copyPrompt(id);
  if(action==="edit")openModal(p);
  if(action==="favorite"){p.favorite=!p.favorite;p.updatedAt=new Date().toISOString();savePrompts();render();showToast(p.favorite?"Added to favorites.":"Removed from favorites.");}
  if(action==="delete"&&confirm('Delete "'+p.title+'"? This cannot be undone.')){prompts=prompts.filter(item=>item.id!==id);savePrompts();render();showToast("Prompt deleted.");}
}
function exportBackup(){
  const backup=JSON.stringify({app:"PromptVault",version:1,exportedAt:new Date().toISOString(),prompts},null,2);
  if(window.AndroidBridge&&typeof AndroidBridge.saveBackup==="function"){AndroidBridge.saveBackup(backup);return;}
  const blob=new Blob([backup],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="promptvault-backup.json";a.click();URL.revokeObjectURL(url);showToast("Backup exported.");
}
function importBackup(file){
  const reader=new FileReader();
  reader.onload=()=>{
    try{
      const data=JSON.parse(reader.result);const incoming=Array.isArray(data)?data:data.prompts;
      if(!Array.isArray(incoming))throw new Error("Invalid backup");
      const valid=incoming.filter(p=>p&&typeof p.title==="string"&&typeof p.content==="string").map(p=>({...p,id:String(p.id||Date.now()+Math.random()),category:CATEGORIES.includes(p.category)?p.category:"Other",tags:Array.isArray(p.tags)?p.tags:[],favorite:Boolean(p.favorite),createdAt:p.createdAt||new Date().toISOString(),updatedAt:p.updatedAt||new Date().toISOString()}));
      if(!valid.length)throw new Error("No valid prompts");
      if(confirm("Import "+valid.length+" prompts? This will add them to your current library.")){prompts=[...valid,...prompts];savePrompts();render();showToast("Backup imported.");}
    }catch{showToast("That file is not a valid PromptVault backup.");}
    $("importFile").value="";
  };
  reader.readAsText(file);
}
$("newPromptBtn").addEventListener("click",()=>openModal());
$("newPromptBtn2").addEventListener("click",()=>openModal());
$("closeModal").addEventListener("click",closeModal);
$("cancelModal").addEventListener("click",closeModal);
$("modalBackdrop").addEventListener("click",e=>{if(e.target===$("modalBackdrop"))closeModal();});
$("promptForm").addEventListener("submit",handleForm);
$("promptGrid").addEventListener("click",event=>{
  const communityBtn=event.target.closest("[data-community-action]");
  if(communityBtn){
    const item=communityPrompts.find(p=>p.index===Number(communityBtn.dataset.index));if(!item)return;
    if(communityBtn.dataset.communityAction==="copy")copyText(item.content);
    if(communityBtn.dataset.communityAction==="import")importCommunityItems([item]);
    return;
  }
  if(activeFilter!=="community")handleCardAction(event);
});
$("promptGrid").addEventListener("change",event=>{
  const checkbox=event.target.closest("[data-community-select]");if(!checkbox)return;
  const index=Number(checkbox.dataset.communitySelect);
  if(checkbox.checked)selectedCommunity.add(index);else selectedCommunity.delete(index);
  $("importSelectedBtn").textContent="Import selected ("+selectedCommunity.size+")";
  $("importSelectedBtn").disabled=selectedCommunity.size===0;
});
$("searchInput").addEventListener("input",()=>{if(activeFilter==="community"){communityVisible=COMMUNITY_PAGE_SIZE;renderCommunity();}else render();});
$("sortSelect").addEventListener("change",()=>{if(activeFilter==="community"){communityVisible=COMMUNITY_PAGE_SIZE;renderCommunity();}else render();});
document.addEventListener("click",e=>{
  const nav=e.target.closest("[data-filter]");if(nav){activeFilter=nav.dataset.filter;render();if(innerWidth<=700)$("sidebar").classList.remove("open");}
});
$("loadCommunityBtn").addEventListener("click",loadCommunity);
$("selectVisibleBtn").addEventListener("click",()=>{
  if(!communityLoaded)return;
  const query=$("searchInput").value.trim().toLowerCase();
  const visible=communityPrompts.filter(p=>[p.title,p.content,p.type,p.contributor,p.forDevs?"developer":"general"].join(" ").toLowerCase().includes(query)).slice(0,communityVisible);
  visible.forEach(p=>selectedCommunity.add(p.index));
  renderCommunity();
});
$("importSelectedBtn").addEventListener("click",()=>{
  const items=communityPrompts.filter(p=>selectedCommunity.has(p.index));
  if(items.length)importCommunityItems(items);
});
$("exportBtn").addEventListener("click",exportBackup);
$("importBtn").addEventListener("click",()=>$("importFile").click());
$("importFile").addEventListener("change",e=>{if(e.target.files[0])importBackup(e.target.files[0]);});
$("menuBtn").addEventListener("click",()=>$("sidebar").classList.toggle("open"));
function setTheme(theme){
  document.documentElement.dataset.theme=theme;
  localStorage.setItem("promptvault.theme",theme);
  const button=$("themeBtn");
  if(button){button.innerHTML=theme==="dark"?"☀ <span>Light mode</span>":"☾ <span>Dark mode</span>";button.setAttribute("aria-label",theme==="dark"?"Switch to light mode":"Switch to dark mode");}
}
const savedTheme=localStorage.getItem("promptvault.theme");
setTheme(savedTheme==="dark"?"dark":"light");
syncPromptsWithAndroid();
$("themeBtn").addEventListener("click",()=>setTheme(document.documentElement.dataset.theme==="dark"?"light":"dark"));
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeModal();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();$("searchInput").focus();}});
if("serviceWorker"in navigator&&location.protocol.startsWith("http"))window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
render();
