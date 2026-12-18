const manager=account.role==="admin",owns=s=>s.sellerId===account.id;
let shared={}, activeSync, live=false, online=false;
const byId=id=>document.getElementById(id);
function queueBatch(){
 return new Promise((resolve,reject)=>{
  const req=db.transaction("queue").objectStore("queue").getAll(null,25);
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
 });
}
function applyBatch(r,ops,previous){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(["meta","sales","queue"],"readwrite");
  const meta=tx.objectStore("meta"),sales=tx.objectStore("sales"),queue=tx.objectStore("queue");
  const state=meta.get("state"),allOps=queue.getAll(),keys=queue.getAllKeys();
  let next;
  tx.onabort=()=>reject(Error("Stockage indisponible"));
  tx.oncomplete=()=>resolve(next);
  keys.onsuccess=()=>{
    const current=state.result||{};
    if(current.cursor!==previous.cursor||current.generation!==previous.generation||current.version!==previous.version){
      next=current;return;
    }
    const outstanding=new Set();
    allOps.result.forEach((op,i)=>{
      if(r.results.some(a=>a.id===op.id))queue.delete(keys.result[i]);
      else if(op.generation===r.generation)outstanding.add(op.data.id);
    });
    if(r.generation!==current.generation)sales.clear();
    for(const result of r.results){
      const id=ops.find(op=>op.id===result.id).data.id;
      if(result.result!=="ok"&&!outstanding.has(id))sales.delete(id);
    }
    for(const s of r.updates)if(!outstanding.has(s.id))sales.put(s);
    next={...current,generation:r.generation,cursor:r.cursor,version:r.version};
    if(r.catalog)Object.assign(next,{bank:r.bank,catalog:r.catalog});
    if(r.catalog||r.cursor!==current.cursor||r.generation!==current.generation)meta.put(next,"state");
  };
 });
}
function refreshLocal(){
 if(accessBlocked)return;
 if(!shared.catalog)return;
 const saleOpen=!byId("payment-modal").hidden;
 if(!saleOpen && shared.bank && (config?.iban!==shared.bank.iban || config?.beneficiary!==shared.bank.beneficiary))
    config={...shared.bank,seller:account.name};
 if(!saleOpen && !cart.length && byId("admin").hidden && byId("choice").hidden && catalog!==shared.catalog){
    catalog=shared.catalog;
    if(live)renderCatalog();
 }
 if(!live && config){
    live=true;start();
 }else if(!live && manager)byId("setup-modal").hidden=false;
}
async function poll(){
 if(Date.now()>=account.expires){location.reload();return}
 try{
 let more;
 do{
   const previous=shared;
   const ops=await queueBatch();
   const r=await request("sync",{ops,cursor:previous.cursor||0,version:previous.version,generation:previous.generation});
   if(r.name && r.name!==account.name){
     account.name=r.name;
     if(config)config.seller=r.name;
     await put("meta",account,"session");
   }
   if(previous.generation && previous.generation!==r.generation && !byId("payment-modal").hidden){
     byId("seller-chip").textContent=account.name+" · Réinitialisation en attente";
     return;
   }
   shared=await applyBatch(r,ops,previous);
   online=true;
   refreshLocal();
   if(r.results.some(a=>a.result!=="ok"))toast("Vente isolée pour vérification administrateur.");
   else if(previous.generation && previous.generation!==shared.generation)toast("Nouvel historique synchronisé.");
   if(r.updates.length||ops.length||previous.generation!==shared.generation){
     if(byId("historique-view").classList.contains("active"))await renderHistory();
     if(byId("stats-view").classList.contains("active"))await renderStats();
     if(manager&&!byId("admin").hidden)byId("admin-totals").innerHTML=financialSummary(report(await all("sales")),true);
   }
   more=r.more||ops.length===25;
 }while(more)
 }catch(e){
   if(accessBlocked||e.status===423)return;
   online=false;refreshLocal();
 }
 if(accessBlocked)return;
 byId("seller-chip").textContent=account.name+(online?"":" · Hors ligne");
 if(!live&&!manager)toast(online?"Configuration bancaire en attente.":"Connexion initiale nécessaire.");
}
function syncNow(){
 if(accessBlocked)return;
 if(activeSync)return activeSync;
 activeSync=poll().finally(()=>activeSync=null);
 return activeSync;
}
async function connectShop(){
 shared=await get("meta","state")||{};
 await offerMigration().catch(()=>toast("Lecture de la v13 indisponible. Données locales conservées."));
 byId("settings-btn").hidden=byId("export-btn").hidden=byId("by-seller").hidden=!manager;
 byId("by-seller").onchange=renderHistory;
 if(accessBlocked)return;
 refreshLocal();
 await syncNow();
 setInterval(()=>{if(!document.hidden)syncNow()},5000);
 window.addEventListener("online",syncNow);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)syncNow()});
}
async function manage(action,data={}){
 check(manager,"Accès réservé.");
 const answer=await request(action,{generation:shared.generation,version:shared.version,...data});
 await activeSync;
 await syncNow();
 return answer;
}
async function bankChange(data){
 const iban=data.iban.replace(/\s/g,"").toUpperCase(),beneficiary=clean(data.beneficiary);
 EPC.validate({iban,beneficiary});
 byId("setup-form").elements.password.value="";
 if(!confirm("Appliquer à tous les appareils ?\n"+beneficiary+"\n"+iban))return;
 await manage("bank",{iban,beneficiary,password:data.password,confirm:true,version:+byId("setup-form").dataset.version||shared.version});
 byId("setup-modal").hidden=true;
}
async function correctSale(id){
 const s=await get("sales",id);
 const qty=[];
 for(const i of s.items){
   const value=prompt("Quantité · "+label(i),String(i.qty));
   if(value===null)return;
   qty.push(integer(Number(value),999,0));
 }
 const input=prompt("Don (€)",String(s.donation/100));
 if(input===null)return;
 const donation=Number(input.replace(",","."))===0?0:money(input);
 const total=s.items.reduce((v,i,k)=>v+i.price*qty[k],donation);
 const received=s.payment.type==="cash"?money(prompt("Espèces reçues (€)",String((s.payment.received||total)/100))||""):undefined;
 if(confirm("Corriger cette vente à "+eur(total)+" ? Aucun remboursement automatique."))await manage("correct",{id,revision:s.revision,qty,donation,received});
}
async function devices(){
 const box=byId("device-list"),info=await manage("devices");
 box.replaceChildren();
 const profiles=info.devices.filter(x=>x.disabled!==1&&x.id!==account.id);
 if(!profiles.length)box.textContent="Aucun autre appareil actif.";
 for(const d of profiles){
   if(d.role==="seller"){
     const banned=d.disabled===2;
     const action=document.createElement("button");
     action.className=banned?"primary":"secondary";
     action.textContent=(banned?"Débannir · ":"Bannir · ")+d.name;
     action.onclick=()=>guard(async()=>{
       if(!confirm((banned?"Rétablir l’accès de ":"Suspendre l’accès de ")+d.name+" sur tous ses appareils ?"))return;
       await manage(banned?"unban":"ban",{id:d.id});
       await devices();
     });
     box.append(action);
     if(banned)continue;
   }
   const btn=document.createElement("button");
   btn.className="secondary";btn.textContent="Révoquer · "+d.name;
   btn.onclick=()=>guard(async()=>{if(confirm("Révoquer toutes les sessions de "+d.name+" sur tous ses appareils ?")){await manage("revoke",{id:d.id});await devices()}});
   box.append(btn);
 }
 byId("archive").textContent="Archive de récupération ("+info.recovery+")";
}
byId("access").onclick=()=>guard(devices);
byId("archive").onclick=()=>guard(async()=>{
 const a=document.createElement("a");
 a.download="recuperation.json";
 a.href=URL.createObjectURL(new Blob([JSON.stringify(await manage("recovery"))],{type:"application/json"}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
});
byId("bank-edit").onclick=()=>{
 const form=byId("setup-form");
 form.dataset.version=shared.version;
 form.elements.iban.value=config.iban;form.elements.beneficiary.value=config.beneficiary;
 byId("bank-back").hidden=false;byId("admin").hidden=true;byId("setup-modal").hidden=false;
};
byId("reset-all").onclick=()=>{
 byId("reset-word").value=byId("admin-pass").value="";
 byId("sensitive").dataset.generation=shared.generation;
 byId("sensitive").showModal();
};
byId("reset-back").onclick=()=>byId("sensitive").close();
byId("reset-ok").onclick=()=>guard(async()=>{
 const password=byId("admin-pass").value,word=byId("reset-word").value;
 byId("admin-pass").value="";
 byId("sensitive").close();
 check(word==="RESET"&&password,"Confirmation incomplète.");
 await manage("reset",{password,confirm:word,generation:byId("sensitive").dataset.generation});
 byId("admin").hidden=true;
 toast("Historiques réinitialisés.");
});
byId("bank-back").onclick=()=>{byId("setup-form").reset();byId("setup-modal").hidden=true};

// Lecture seule. Ne jamais synchroniser la v13 automatiquement avec une nouvelle génération.
async function offerMigration(){
 const old=await new Promise((resolve,reject)=>{
   const req=indexedDB.open("elan-caisse");
   req.onupgradeneeded=()=>req.transaction.abort();
   req.onerror=()=>req.error.name==="AbortError"?resolve(null):reject(req.error);
   req.onsuccess=()=>resolve(req.result);
 });
 if(!old)return;
 const read=req=>new Promise((resolve,reject)=>{
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>reject(req.error);
 });
 let activated,count,settings,previous;
 try{
   const tx=old.transaction(["meta","sales"],"readonly"),meta=tx.objectStore("meta");
   [activated,count,settings,previous]=await Promise.all([
     read(meta.get("device-activation-v1")),read(tx.objectStore("sales").count()),
     manager?read(meta.get("config")):null,manager?read(meta.get("catalog")):null
   ]);
   if(!activated)return;
   if(settings&&!shared.bank){
     const fields=byId("setup-form").elements;
     fields.iban.value=settings.iban;
     fields.beneficiary.value=settings.beneficiary;
   }
   if(previous){
     byId("legacy-catalog").hidden=false;
     byId("legacy-catalog").onclick=()=>guard(()=>preview(previous));
   }
   if(!count)return;
   const rows=await read(old.transaction("sales","readonly").objectStore("sales").getAll());
   byId("legacy").hidden=false;
   byId("legacy-info").textContent=count+" transaction(s) sur cet appareil. "+(manager?
     "Vérifiez la sauvegarde avant de fusionner.":"Transmettez la sauvegarde à l’administrateur en privé.");
   byId("legacy-download").onclick=()=>{
     const link=document.createElement("a");
     link.href=URL.createObjectURL(salesBackup(rows));
     link.download="Sma3il-v13-"+Date.now()+".json";
     link.click();
     setTimeout(()=>URL.revokeObjectURL(link.href),60000);
   };
   if(manager&&!await get("meta","legacy-imported")){
     const button=byId("legacy-import");
     button.hidden=false;
     button.onclick=()=>guard(async()=>{
       if(!confirm("Fusionner "+count+" transaction(s) de la v13 avec l’historique commun ? Les ventes de test seront incluses."))return;
       const result=await manage("import",{rows});
       await put("meta",true,"legacy-imported");
       button.hidden=true;
       byId("legacy-info").textContent=result.added+" ajoutée(s), "+result.conflicts+" conflit(s). Les ventes existantes sont conservées.";
     });
   }
 }finally{old.close()}
}
