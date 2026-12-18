let db;
const openDB = () =>
  new Promise((res, rej) => {
    const r = indexedDB.open("sma3il-central", 1);
    r.onblocked = () => {
      document.getElementById("activation-error").textContent =
        "Fermez les autres fenêtres de la caisse pour terminer la mise à jour.";
    };
    r.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion === 0) {
        r.result.createObjectStore("meta");
        r.result.createObjectStore("queue",{autoIncrement:true});
        r.result.createObjectStore("sales", { keyPath: "id" });
      }
    };
    r.onsuccess = () => {
      db = r.result;
      db.onversionchange = () => db.close();
      document.getElementById("activation-error").textContent = "";
      res();
    };
    r.onerror = () => rej(r.error);
  });
const get = (store, key) =>
  new Promise((res, rej) => {
    const r = db.transaction(store).objectStore(store).get(key);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

function write(store, fn) {
  return new Promise((resolve, reject) => {
    if (store === "sales" && accessBlocked) return reject(Error("Profil banni."));
    const tx = db.transaction(store==="sales"?["sales","queue","meta"]:store, "readwrite");
    let result, error;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () =>
      reject(error || tx.error || Error("Enregistrement impossible."));
    const run = (callback) => {
      try {
        result = callback();
      } catch (e) {
        error = e;
        tx.abort();
      }
    };
    const table=tx.objectStore(store);
    if(store!=="sales") return run(()=>fn(table,run));
    const banned=tx.objectStore("meta").get("banned");
    const read=tx.objectStore("meta").get("state");
    read.onsuccess=()=>run(()=>{
      check(!accessBlocked && !banned.result, "Profil banni.");
      const state=read.result;
      check(state?.generation && state.generation===shared.generation && account.expires>Date.now(),"Reconnectez la caisse.");
      function stage(data,create){
        check(!accessBlocked, "Profil banni.");
        tx.objectStore("queue").add({id:crypto.randomUUID(),actor:account.id,generation:state.generation,create,data});
        table[create?"add":"put"](data);
      }
      fn({get:key=>table.get(key),add:s=>stage(s,true),put:s=>stage(s,false)},run);
      tx.addEventListener("complete",()=>setTimeout(syncNow,0));
    });
  });
}
const put = (store, val, key) => write(store, (t) => t.put(val, key));

let account, accessBlocked=false;
const lockChannel = typeof BroadcastChannel==="function" ? new BroadcastChannel("sma3il-access") : null;
if(lockChannel) lockChannel.onmessage=({data})=>{
  if(account?.role==="seller" && data===account.id) blockSeller(false);
};
function blockSeller(notify=true){
  if(accessBlocked)return;
  accessBlocked=true;
  // Retirer aussi les fenêtres de paiement, sans attendre le stockage ou une navigation.
  const screen=document.createElement("main");
  screen.id="activation";
  screen.innerHTML='<section class="modal"><h1>Accès suspendu</h1><p id="activation-error" role="alert">Profil banni. Seul l’administrateur peut rétablir votre accès.</p></section>';
  document.body.replaceChildren(screen);
  if(notify)lockChannel?.postMessage(account.id);
  const saved=put("meta",true,"banned").catch(()=>{});
  async function retry(){
    try{
      await saved;
      const state=await request("access");
      if(state.active!==true)throw Error();
      await put("meta",false,"banned");
      location.reload();
    }catch{setTimeout(retry,5000)}
  }
  setTimeout(retry,5000);
}
const apiRoot="https://desktop-qeh8p23.taila43899.ts.net";
async function request(action,data={},token=account?.token) {
  if(accessBlocked && action!=="access") throw Error("Profil banni.");
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
    const r=await fetch(apiRoot+"/"+action,{method:"POST",cache:"no-store",credentials:"omit",redirect:"error",signal:controller.signal,
      headers:{"Content-Type":"application/json",Accept:"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify(data)});
    if(r.status===401 && account){if(account.role==="seller")await put("meta",true,"seller-locked");await put("meta",null,"session");location.reload();throw Error("Session expirée.")}
    if(r.status===423 && account?.role==="seller"){
      blockSeller();
      throw Object.assign(Error("Accès suspendu."),{status:423});
    }
    if(!r.ok)throw Object.assign(Error(r.status===429?"Trop de tentatives. Réessayez plus tard.":
      r.status===423?"Profil banni. Contactez l’administrateur.":
      r.status===409?"Nom déjà utilisé. Ajoutez une initiale.":
      action==="password"?"Mot de passe incorrect.":
      action==="connect"?(r.status===400?"Vérifiez votre nom.":"Code incorrect ou délai dépassé. Recommencez."):"Accès ou opération refusée."),{status:r.status});
    return await r.json();
  }finally{clearTimeout(timer)}
}
(async function activateDevice() {
  if (window.self !== window.top) return;
  const form = document.getElementById("activation-form");
  const input = document.getElementById("activation-password");
  const button = form.querySelector("button");
  const error = document.getElementById("activation-error");
  function enable(enabled) {
    input.disabled = button.disabled = !enabled;
  }

  async function unlock() {
    enable(false);
    document.getElementById("private-ui").replaceWith(
      document.getElementById("private-ui").content
    );
    // Les scripts restent inertes dans le modèle tant que l’appareil est verrouillé.
    const scripts = document.getElementById("private-scripts");
    for (const source of scripts.content.querySelectorAll("script")) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        if (source.integrity) script.integrity = source.integrity;
        script.onload = resolve;
        script.onerror = reject;
        script.src = source.getAttribute("src");
        document.body.append(script);
      });
    }
    scripts.remove();
    document.getElementById("activation").remove();
  }

  const device=document.getElementById("device-code");
  const name=document.getElementById("nickname");
  const back=document.getElementById("login-back");
  let step=null;
  function showStep(next){
    step=next;
    input.value=device.value=name.value="";
    input.parentElement.hidden=!!step;
    name.parentElement.hidden=step?.next!=="name";
    device.parentElement.hidden=step?.next!=="code";
    back.hidden=!step;
    button.textContent=step?"Se connecter":"Continuer";
    enable(true);
    name.disabled=name.parentElement.hidden;
    device.disabled=device.parentElement.hidden;
    input.disabled=!!step;
  }
  back.onclick=()=>{error.textContent="";showStep(null)};
  form.addEventListener("submit",async e=>{
    e.preventDefault();
    if(button.disabled)return;
    button.disabled=back.disabled=true;
    error.textContent="";
    try {
      if(!step){
        const password=input.value;
        input.value="";
        showStep(await request("password",{password}));
        return;
      }
      const payload=step.next==="code"?{code:device.value.trim()}:{name:name.value.trim()};
      const session=await request("connect",payload,step.key);
      await put("meta",session.id,"device");
      await put("meta",session,"session");
      account=session;
      await unlock();
    }catch(err){
      showStep(null);
      error.textContent=err.status?err.message:"Connexion impossible. Vérifiez le réseau et réessayez.";
    }finally{back.disabled=false}
  });

  if ("serviceWorker" in navigator)
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" })
      .catch(() => { error.textContent = "Cache hors ligne indisponible."; });

  try {
    await openDB();
    const saved=await get("meta","session");
    const legacyCode=await get("meta","code");
    if(legacyCode)await put("meta",null,"code");
    if(await get("meta","pairing"))await put("meta",null,"pairing");
    if(saved?.expires>Date.now()){
      account=saved;
      if(saved.role==="seller"){
        if(await get("meta","banned"))return blockSeller();
        try{await request("access")}
        catch(e){
          if(accessBlocked||e.status===401)return;
          // Une panne réseau seule ne retire pas l'accès hors ligne déjà autorisé.
        }
      }
      await unlock();
    }
    else if(window.crypto?.subtle){
      if((await get("meta","device"))&&!legacyCode&&!saved&&await get("meta","seller-locked")){
        form.hidden=true;
        error.textContent="Accès vendeur révoqué. Contactez l’administrateur.";
        return;
      }
      showStep(null);
    }
    else error.textContent = "Ouvrez la caisse en HTTPS dans Safari.";
  } catch {
    error.textContent = "Ouverture impossible. Vérifiez le stockage local et rechargez la page.";
  }
})();
