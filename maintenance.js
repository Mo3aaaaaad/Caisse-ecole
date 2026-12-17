// Maintenance locale. L'accès à la fenêtre ne confère aucun droit de suppression.
(() => {
  const publicKey = "BGgsnQtS4qgwgpSXAHbTCBHSffh4RB+AKtjhJ3Z8moZxzbF/hKsSSG6Bh07KGtI/jsBOAaWiICaqGAozUC1UjMQ=";
  const keyName = "history-maintenance-v1";
  const dialog = $("#maintenance");
  const message = $("#maintenance-info");
  const link = $("#maintenance-download");
  const submit = $("#maintenance-confirm");
  const auth = $("#maintenance-auth");
  const copy = $("#maintenance-copy");
  const random = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    b => b.toString(16).padStart(2, "0")).join("");
  const unpack = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const invalid = "Autorisation invalide, déjà utilisée ou destinée à une autre installation.";
  let challenge, token, snapshot, backup, verified = false, running = false;

  function checkTime(issued) {
    const age = Math.floor(Date.now() / 1000) - issued;
    check(age >= 0 && age < 1800, "Autorisation expirée ou horloge incorrecte.");
  }

  async function verify(raw) {
    const parsed = JSON.parse(raw);
    const { payload, signature } = parsed;
    check(typeof payload === "string" && typeof signature === "string" &&
      raw === JSON.stringify({ payload, signature }), invalid);
    const [action, target, time] = payload.split("|");
    check(action === "Sma3ilShop/reset-sales/v1" && target === challenge &&
      /^\d{10}$/.test(time) && payload === [action,target,time].join("|"), invalid);
    const bytes = unpack(signature);
    check(bytes.length === 64 && btoa(atob(signature)) === signature, invalid);
    const key = await crypto.subtle.importKey("raw", unpack(publicKey),
      { name:"ECDSA", namedCurve:"P-256" }, false, ["verify"]);
    check(await crypto.subtle.verify({name:"ECDSA", hash:"SHA-256"}, key,
      bytes, new TextEncoder().encode(payload)), invalid);
    checkTime(Number(time));
    check(await get("meta",keyName) === target, invalid);
    return Number(time);
  }

  // La sauvegarde, le défi et la durée sont contrôlés de nouveau sous verrou.
  // Une interruption annule ensemble l'effacement et la rotation du défi.
  function commit(issued) {
    return new Promise((resolve,reject) => {
      const tx = db.transaction(["meta","sales"],"readwrite");
      const meta = tx.objectStore("meta"), sales = tx.objectStore("sales");
      const current = meta.get(keyName), rows = sales.getAll();
      let error;
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(error || Error("Opération annulée."));
      rows.onsuccess = () => {
        try {
          checkTime(issued);
          check(current.result === challenge, invalid);
          check(snapshot && JSON.stringify(rows.result) === snapshot,
            "Les ventes ont changé. Recommencez avec une nouvelle sauvegarde.");
          meta.put(challenge.split(".")[0] + "." + random(), keyName);
          sales.clear();
        } catch(e) {
          error = e;
          tx.abort();
        }
      };
    });
  }

  function clearStep() {
    verified = false;
    token = snapshot = backup = null;
    if (link.href) URL.revokeObjectURL(link.href);
    link.removeAttribute("href");
    auth.value = copy.value = "";
    $("#maintenance-save").hidden = submit.hidden = true;
    message.textContent = "";
  }

  async function run(fn) {
    if (running) return;
    running = true;
    dialog.querySelector("fieldset").disabled = true;
    try {
      await fn();
    } catch (e) {
      clearStep();
      message.textContent = e instanceof SyntaxError || e instanceof DOMException
        ? "Fichier invalide ou opération indisponible." : e.message;
    } finally {
      running = false;
      dialog.querySelector("fieldset").disabled = false;
    }
  }

  let taps = 0, last = 0;
  $(".topbar .brand-mark").onclick = () => {
    const now = performance.now();
    taps = now - last < 800 ? taps + 1 : 1;
    last = now;
    if (taps < 7) return;
    taps = 0;
    if (busy || cart.length || pending) return toast("Terminez d’abord la vente en cours.");
    run(async () => {
      dialog.showModal();
      challenge = await write("meta", (store, resume) => {
        const request = store.get(keyName);
        request.onsuccess = () => resume(() => {
          if (request.result) return request.result;
          const id = random() + "." + random();
          store.add(id,keyName);
          return id;
        });
      });
      $("#maintenance-id").value = challenge;
    });
  };
  $("#maintenance-id").onclick = e => e.target.select();
  dialog.oncancel = e => { if (running) e.preventDefault(); };
  $("#maintenance-close").onclick = () => dialog.close();
  dialog.onclose = clearStep;

  auth.onchange = () => run(async () => {
    const file = auth.files[0];
    clearStep();
    if (!file) return;
    check(file.size <= 1024, invalid);
    token = await file.text();
    await verify(token);
    const rows = await all("sales");
    check(rows.length, "L’historique est déjà vide.");
    // Refuser l'effacement si une vente ne peut plus être restaurée par l'import JSON.
    rows.forEach(sale);
    snapshot = JSON.stringify(rows);
    backup = salesBackup(rows);
    check(backup.size <= 64 * 1024 * 1024, "Sauvegarde trop volumineuse pour la restauration.");
    link.download = "Sma3il-ventes-" + Date.now() + ".json";
    link.href = URL.createObjectURL(backup);
    $("#maintenance-save").hidden = false;
    message.textContent = rows.length + " transaction(s). Enregistrez le fichier puis sélectionnez-le pour le vérifier.";
  });

  copy.onchange = () => run(async () => {
    const file = copy.files[0];
    verified = false;
    submit.hidden = true;
    if (!file) return;
    check(backup && file.size === backup.size && await file.text() === await backup.text(),
      "La sauvegarde ne correspond pas. Réimportez l’autorisation.");
    await verify(token);
    message.textContent = "Sauvegarde vérifiée. Le catalogue et les réglages seront conservés.";
    verified = true;
    submit.hidden = false;
  });

  submit.onclick = () => run(async () => {
    check(verified && !submit.hidden && backup && copy.files.length === 1, invalid);
    if (!confirm("Effacer définitivement toutes les ventes et tous les dons de cette installation ?")) return;
    const issued = await verify(token);
    await commit(issued);
    clearStep();
    location.reload();
  });
})();
