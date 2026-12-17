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
    const read=tx.objectStore("meta").get("state");
    read.onsuccess=()=>run(()=>{
      const state=read.result;
      check(state?.generation && state.generation===shared.generation && account.expires>Date.now(),"Reconnectez la caisse.");
      function stage(data,create){
        tx.objectStore("queue").add({id:crypto.randomUUID(),actor:account.id,generation:state.generation,create,data});
        table[create?"add":"put"](data);
      }
      fn({get:key=>table.get(key),add:s=>stage(s,true),put:s=>stage(s,false)},run);
      tx.addEventListener("complete",()=>setTimeout(syncNow,0));
    });
  });
}
const put = (store, val, key) => write(store, (t) => t.put(val, key));

let account;
const apiRoot="https://desktop-qeh8p23.taila43899.ts.net";
async function request(action,data={},token=account?.token) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
    const r=await fetch(apiRoot+"/"+action,{method:"POST",cache:"no-store",credentials:"omit",redirect:"error",signal:controller.signal,
      headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify(data)});
    if(r.status===401 && account){await put("meta",null,"session");location.reload();throw Error("Session expirée.")}
    if(!r.ok)throw Object.assign(Error(r.status===429?"Trop de tentatives. Réessayez plus tard.":
      r.status===409?"Ce pseudo est déjà utilisé. Refusez la demande puis choisissez un autre pseudo.":
      action==="join"?"Vérifiez votre pseudo ou réessayez plus tard.":"Accès ou opération refusée."),{status:r.status});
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
  const seller=document.getElementById("seller-login");
  const toggle=document.getElementById("switch-login");
  const status=document.getElementById("pair-status");
  const sellerButton=seller.querySelector("button");
  function choose(admin){
    seller.hidden=admin;
    form.hidden=!admin;
    toggle.textContent=admin?"Accès vendeur":"Accès administrateur";
    document.getElementById("profile-label").textContent=admin?"Accès administrateur":"Accès vendeur";
    error.textContent="";
    input.value="";
  }
  toggle.onclick=()=>choose(form.hidden);
  async function waitForApproval(ticket){
    seller.hidden=form.hidden=toggle.hidden=true;
    status.hidden=false;
    status.textContent=ticket.name+" · Référence "+ticket.id+" — En attente de validation par l’administrateur. Montre-lui cette référence.";
    try {
      const session=await request("pair",{},ticket.token);
      if(!session.pending){
        if(session.role!=="seller")throw Error("Profil incorrect.");
        session.token=ticket.token;
        await put("meta",session.id,"device");
        await put("meta",session,"session");
        await put("meta",null,"pairing");
        account=session;
        return unlock();
      }
    }catch(e){
      if(e.status===401){
        await put("meta",null,"pairing");
        status.hidden=true;
        toggle.hidden=false;
        choose(false);
        error.textContent="Demande expirée ou refusée. Réessayez avec votre pseudo.";
        return;
      }
      status.textContent+=" Connexion en attente…";
    }
    setTimeout(()=>waitForApproval(ticket),5000);
  }
  seller.onsubmit=async e=>{
    e.preventDefault();
    if(sellerButton.disabled)return;
    sellerButton.disabled=toggle.disabled=true;
    error.textContent="";
    try{
      const ticket=await request("join",{name:document.getElementById("nickname").value.trim()});
      await put("meta",ticket,"pairing");
      await waitForApproval(ticket);
    }catch(e){error.textContent=e.message}
    finally{sellerButton.disabled=toggle.disabled=false}
  };
  form.addEventListener("submit",async e=>{
    e.preventDefault();
    if(button.disabled)return;
    toggle.disabled=true;
    enable(false);
    try {
      const session=await request("login",{code:device.value.trim(),password:input.value});
      const previous=await get("meta","device");
      if(previous && previous!==session.id)throw Error("Utilisez le code de cet appareil.");
      await put("meta",session.id,"device");
      await put("meta",device.value.trim(),"code");
      await put("meta",session,"session");
      account=session;
      await unlock();
    }catch(err){error.textContent=err.message;enable(true)}
    finally{input.value="";toggle.disabled=false}
  });

  if ("serviceWorker" in navigator)
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" })
      .catch(() => { error.textContent = "Cache hors ligne indisponible."; });

  try {
    await openDB();
    device.value=await get("meta","code")||"";
    const saved=await get("meta","session");
    if (saved?.expires>Date.now()){account=saved;await unlock();}
    else if (window.crypto?.subtle) {
      const paired=await get("meta","device");
      if(paired&&!device.value){
        seller.hidden=toggle.hidden=true;
        error.textContent="Accès vendeur révoqué. Contactez l’administrateur.";
        return;
      }
      enable(true);
      sellerButton.disabled=toggle.disabled=false;
      choose(!!device.value);
      toggle.hidden=!!paired;
      const ticket=await get("meta","pairing");
      if(ticket)await waitForApproval(ticket);
    }
    else error.textContent = "Ouvrez la caisse en HTTPS dans Safari.";
  } catch {
    error.textContent = "Ouverture impossible. Vérifiez le stockage local et rechargez la page.";
  }
})();
