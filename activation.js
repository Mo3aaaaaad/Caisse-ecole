let db;
const openDB = () =>
  new Promise((res, rej) => {
    const r = indexedDB.open("elan-caisse", 2);
    r.onblocked = () => {
      document.getElementById("activation-error").textContent =
        "Fermez les autres fenêtres de la caisse pour terminer la mise à jour.";
    };
    r.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion === 0) {
        r.result.createObjectStore("meta");
        r.result.createObjectStore("sales", { keyPath: "id" });
      } else if (oldVersion === 1) {
        // Migration unique des essais. La version et l’effacement sont
        // validés dans la même transaction, indépendamment du cache PWA.
        r.transaction.objectStore("sales").clear();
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
    const tx = db.transaction(store, "readwrite");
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
    run(() => fn(tx.objectStore(store), run));
  });
}
const put = (store, val, key) => write(store, (t) => t.put(val, key));

// Activation locale uniquement. Ce vérificateur est indépendant des rôles administratifs.
(async function activateDevice() {
  if (window.self !== window.top) return;
  const form = document.getElementById("activation-form");
  const input = document.getElementById("activation-password");
  const button = form.querySelector("button");
  const error = document.getElementById("activation-error");
  const salt = "E2G+huPE0Iqby/yK3daYeQ==";
  const expected = "/xEkXziuSorISbQ6xJ2iOmC3wTR+vRjRvBS8P6qxTMo=";
  const keyName = "device-activation-v1";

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

  async function verify(password) {
    const bytes = new TextEncoder().encode(password.normalize("NFC"));
    const key = await crypto.subtle.importKey("raw", bytes, "PBKDF2", false, ["deriveBits"]);
    bytes.fill(0);
    const bits = await crypto.subtle.deriveBits({
      name: "PBKDF2",
      salt: Uint8Array.from(atob(salt), c => c.charCodeAt(0)),
      iterations: 600000,
      hash: "SHA-256",
    }, key, 256);
    const digest = new Uint8Array(bits);
    const target = atob(expected);
    let diff = target.length ^ digest.length;
    for (let i = 0; i < digest.length; i++) diff |= digest[i] ^ target.charCodeAt(i);
    digest.fill(0);
    return diff === 0;
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (button.disabled || !input.value) return;
    enable(false);
    error.textContent = "";
    try {
      const result = verify(input.value);
      input.value = "";
      if (!(await result)) {
        error.textContent = "Mot de passe incorrect. Réessayez.";
        enable(true);
        input.focus();
        return;
      }
      await put("meta", true, keyName);
      await unlock();
    } catch {
      error.textContent = "Activation impossible. Vérifiez le stockage local et relancez la caisse.";
    }
  });

  if ("serviceWorker" in navigator)
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" })
      .catch(() => { error.textContent = "Cache hors ligne indisponible."; });

  try {
    await openDB();
    if ((await get("meta", keyName)) === true) await unlock();
    else if (window.crypto?.subtle) enable(true);
    else error.textContent = "Ouvrez la caisse en HTTPS dans Safari.";
  } catch {
    error.textContent = "Ouverture impossible. Vérifiez le stockage local et rechargez la page.";
  }
})();
