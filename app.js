const $ = (s) => document.querySelector(s),
  eur = (c) =>
    (c / 100).toLocaleString("fr-BE", { style: "currency", currency: "EUR" }),
  uid = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
let db,
  config,
  cart = [];
const openDB = () =>
  new Promise((res, rej) => {
    const r = indexedDB.open("elan-caisse", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("meta");
      r.result.createObjectStore("sales", { keyPath: "id" });
    };
    r.onsuccess = () => {
      db = r.result;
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
function check(ok, message = "Fichier ou données invalides.") {
  if (!ok) throw Error(message);
}
function clean(s) {
  check(
    typeof s === "string" &&
      s.trim() &&
      s.length <= 80 &&
      !/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u.test(s),
    "Vérifiez les champs de texte.",
  );
  return s.trim();
}
function money(s) {
  check(/^\d{1,7}([.,]\d{1,2})?$/.test(s), "Prix invalide.");
  const [euros, cents = ""] = s.split(/[.,]/);
  const n = Number(euros) * 100 + Number(cents.padEnd(2, "0"));
  check(n > 0, "Prix nul.");
  return n;
}
const sum = (items) => items.reduce((a, x) => a + x.qty * x.price, 0);
const label = (x) => x.name + (x.option ? " + " + x.option : "");
const all = (store) =>
  new Promise((res, rej) => {
    const r = db.transaction(store).objectStore(store).getAll();
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
function renderCart() {
  const count = cart.reduce((a, x) => a + x.qty, 0),
    total = cart.reduce((a, x) => a + x.price * x.qty, 0);
  $("#cart-count").textContent = `${count} article${count > 1 ? "s" : ""}`;
  $("#cart-total").textContent = eur(total);
  $("#checkout-btn").disabled = !cart.length;
  $("#cart-items").innerHTML = cart.length
    ? cart
        .map(
          (x, index) =>
            `<div class="cart-row"><div><b>${esc(label(x))}</b><small>${eur(x.price)} · ${eur(x.price * x.qty)}</small></div><div class="qty"><button data-minus="${index}" aria-label="Retirer une unité">−</button><b>${x.qty}</b><button data-plus="${index}" aria-label="Ajouter une unité">＋</button></div></div>`,
        )
        .join("")
    : `<div class="empty-state">Panier vide</div>`;
}

function add(item) {
  const x = cart.find((a) =>
    ["id", "price", "name", "category", "option", "extra"].every(
      (k) => a[k] === item[k],
    ),
  );
  check(
    (x?.qty || 0) + (item.qty || 1) <= 999 &&
      sum(cart) + item.price * (item.qty || 1) <= 99999999999,
    "Limite de la vente atteinte.",
  );
  if (x) x.qty += item.qty || 1;
  else cart.push({ ...item, qty: item.qty || 1 });
  renderCart();
}
function show(id) {
  document
    .querySelectorAll(".view")
    .forEach((v) => v.classList.toggle("active", v.id === `${id}-view`));
  document
    .querySelectorAll(".nav-item")
    .forEach((v) => v.classList.toggle("active", v.dataset.view === id));
  window.scrollTo(0, 0);
  if (id === "historique") renderHistory();
  if (id === "stats") renderStats();
}
function openModal(id) {
  $(id).hidden = false;
}
function closeModal(e) {
  const b = e.target.closest("[data-close]");
  if (b) b.closest(".modal-backdrop").hidden = true;
}
function renderHistory() {
  all("sales").then((rows) => {
    const q = $("#history-search").value.toLowerCase(),
      f = $("#history-filter").value;
    rows = rows
      .filter(
        (s) =>
          (f === "all" || s.payment.type === f || s.payment.status === f) &&
          (!q ||
            (s.id + s.seller + s.items.map((i) => label(i)).join(" "))
              .toLowerCase()
              .includes(q)),
      )
      .sort((a, b) => b.timestamp - a.timestamp);
    $("#history-list").innerHTML = rows.length
      ? rows
          .map(
            (s) =>
              `<div class="history-row"><div><strong>${s.items.map((i) => `${i.qty}× ${esc(label(i))}`).join(", ")}</strong><small>${new Date(s.timestamp).toLocaleString("fr-BE")} · ${esc(s.seller)}<br>${esc(s.id)}${s.payment.received == null ? "" : `<br>Reçu : ${eur(s.payment.received)} · Rendu : ${eur(s.payment.change)}`}</small></div><span class="badge ${s.payment.type === "cash" ? "cash" : ""}">${method(s.payment.type) + " · " + status(s)}</span><strong>${eur(s.total)}</strong>${s.payment.status === "pending" ? `<button class="secondary" data-resume="${esc(s.id)}">Traiter le paiement</button>` : ""}</div>`,
          )
          .join("")
      : `<div class="empty-state">Aucune vente trouvée.</div>`;
  });
}
const method = (t) => (t === "cash" ? "Espèces" : "Virement");
const status = (s) =>
  ({
    pending: "En attente",
    confirmed: "Confirmé manuellement",
    cancelled: "Annulé",
  })[s.payment.status];
async function renderStats() {
  const r = report(await all("sales"));
  for (const k of ["revenue", "average", "cash", "transfer"])
    $("#stat-" + k).textContent = eur(r[k]);
  $("#stat-sales").textContent = r.sales;
  $("#stat-tender").textContent = "Reçu : " + eur(r.received);
  $("#stat-change").textContent = "Rendu : " + eur(r.change);
  $("#stat-legacy").textContent = r.legacyCash ? r.legacyCash + " sans détail du rendu" : "";
  $("#product-stats").innerHTML =
    r.products
      .map(
        (p) =>
          `<div class="breakdown-row"><span>${esc(p.name)}<small>${esc(p.details)}</small></span><b>${p.qty}</b></div>`,
      )
      .join("") ||
    '<div class="empty-state">Les articles vendus apparaîtront ici.</div>';
}
let pending = null,
  busy = false,
  fromHistory = false;

const cashField = $("#cash-received");
const paymentHeading = $(".payment-modal h2");
const methodQuestion = paymentHeading.textContent;

function showCash(visible) {
  $("#cash-form").hidden = !visible;
  $(".pay-options").hidden = visible;
  paymentHeading.textContent = visible ? "Espèces" : methodQuestion;
  cashField.value = "";
  if (visible) {
    $("#qr-error").textContent = "";
    $(".payment-modal").scrollTop = 0;
    updateCash();
  }
}

function updateCash() {
  const total = sum(cart);
  const raw = cashField.value.trim();
  const match = /^(\d{1,9})(?:[,.](\d{1,2}))?$/.exec(raw);
  const received = match
    ? Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0"))
    : null;
  const change = received === null ? null : received - total;
  $("#cash-total").textContent = eur(total);
  $("#cash-result").classList.toggle("short", !!raw && (change === null || change < 0));
  $("#cash-label").textContent = !raw ? "Monnaie à rendre"
    : change === null ? "Saisissez un montant positif avec deux décimales au maximum."
    : change < 0 ? "Montant manquant"
    : change === 0 ? "Aucune monnaie à rendre" : "Monnaie à rendre";
  $("#cash-change").textContent = !raw ? "—" : change ? eur(Math.abs(change)) : "";
  const valid = total > 0 && change !== null && change >= 0;
  $("#confirm-cash").disabled = !valid;
  return valid ? { received, change } : null;
}

cashField.addEventListener("input", updateCash);
$(".cash-keys").addEventListener("click", (event) => {
  const key = event.target.closest("[data-tender]")?.dataset.tender;
  if (!key || busy) return;
  const cents = key === "exact" ? sum(cart) : Number(key);
  cashField.value = Math.floor(cents / 100) + "," + String(cents % 100).padStart(2, "0");
  updateCash();
});

function resetTransfer() {
  showCash(false);
  pending = null;
  const canvas = $("#qr-canvas");
  canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
  for (const id of ["#qr-iban", "#qr-beneficiary", "#qr-amount"]) $(id).textContent = "";
  $("#cancel-payment").hidden = true;
  $("#qr-canvas").hidden = false;
  $(".transfer-details").hidden = false;
  $("#qr-area").hidden = true;
  $("#qr-error").textContent = "";
  document
    .querySelectorAll(".pay-option")
    .forEach((button) => (button.hidden = false));
}

async function showTransfer(sale) {
  resetTransfer();
  const total = sale?.total ?? sum(cart);
  fromHistory = !!sale;
  if (!sale) {
    try {
      const text = EPC.payload(config, total);
      EPC.draw($("#qr-canvas"), text);
    } catch (error) {
      $("#qr-error").textContent =
        error instanceof Error && error.constructor === Error
          ? error.message
          : "Impossible de vérifier le QR bancaire.";
      return;
    }
    sale = snapshot("transfer", "pending");
    await write("sales", (t) => t.add(sale));
  } else {
    $("#qr-canvas").hidden = true;
    $(".transfer-details").hidden = true;
    $("#qr-error").textContent =
      sale.seller +
      " · " +
      eur(total) +
      " · " +
      sale.id +
      " — " +
      sale.items.map((i) => i.qty + "× " + label(i)).join(", ");
  }
  pending = sale;
  $("#cancel-payment").hidden = false;
  openModal("#payment-modal");
  if (!fromHistory) {
    $("#qr-amount").textContent = eur(total);
    $("#qr-beneficiary").textContent = "Bénéficiaire : " + config.beneficiary;
    $("#qr-iban").textContent =
      "IBAN : " + config.iban.match(/.{1,4}/g).join(" ");
  }
  document
    .querySelectorAll(".pay-option")
    .forEach((button) => (button.hidden = true));
  $("#qr-area").hidden = false;
  $(".payment-modal").scrollTop = 0;
}

function snapshot(type, status) {
  check(cart.length > 0, "Panier vide.");
  return {
    id: uid(),
    seller: config.seller,
    timestamp: Date.now(),
    items: structuredClone(cart),
    total: sum(cart),
    payment: { type, status },
  };
}
async function complete(type, state = "confirmed") {
  if ($("#payment-modal").hidden) return;
  if (type === "cash") {
    if (pending || $("#cash-form").hidden) return;
    const tender = updateCash();
    if (!tender) return;
    const sale = snapshot(type, state);
    Object.assign(sale.payment, tender);
    $("#confirm-cash").disabled = true;
    cashField.disabled = true;
    try {
      await write("sales", (t) => t.add(sale));
    } finally {
      cashField.disabled = false;
      updateCash();
    }
  } else {
    if (!pending) return;
    const id = pending.id;
    await write("sales", (t, run) => {
      const req = t.get(id);
      req.onsuccess = () =>
        run(() => {
          const sale = req.result;
          check(sale?.payment.status === "pending", "Vente déjà traitée.");
          sale.payment.status = state;
          t.put(sale);
        });
    });
  }
  const resume = type === "transfer" && fromHistory;
  if (!resume) {
    cart = [];
    renderCart();
  }
  $("#payment-modal").hidden = true;
  resetTransfer();
  show(state === "confirmed" ? "caisse" : resume ? "historique" : "caisse");
  toast(
    state === "confirmed"
      ? "Vente enregistrée dans l’historique"
      : "Vente annulée",
  );
}
function esc(s) {
  return String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[c],
  );
}
function toast(s) {
  const t = $("#toast");
  clearTimeout(toast.timer);
  t.textContent = s;
  t.classList.add("show");
  toast.timer = setTimeout(() => t.classList.remove("show"), 2500);
}

async function guard(fn) {
  if (busy) return;
  busy = true;
  try {
    await fn();
  } catch (e) {
    toast(e.message || "Opération impossible.");
  } finally {
    busy = false;
  }
}
async function init() {
  if (window.self !== window.top) return;
  if ("serviceWorker" in navigator)
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .catch(() => toast("Cache hors ligne indisponible."));
  await openDB();
  config = await get("meta", "config");
  catalog = seed(await get("meta", "catalog"));
  if (config) start();
  else $("#setup-modal").hidden = false;
}
function start() {
  $("#app").hidden = false;
  $("#setup-modal").hidden = true;
  $("#seller-chip").textContent = config.seller;
  renderCatalog();
  renderCart();
}
document.addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target;
  guard(async () => {
    if (form.id === "cash-form") return complete("cash");
    const data = Object.fromEntries(new FormData(form));
    if (form.id === "setup-form") {
      const next = {
        seller: clean(data.seller),
        beneficiary: clean(data.beneficiary),
        iban: data.iban.replace(/\s/g, "").toUpperCase(),
      };
      EPC.validate(next);
      await write("meta", (t) => t.add(next, "config"));
      config = next;
      form.reset();
      start();
    }
    if (form.id === "product-form") await submitProduct(form);
    if (form.id === "custom-form") {
      check(Number.isInteger(+data.qty) && +data.qty >= 1);
      add({
        id: "custom-" + uid(),
        category: "Vente personnalisée",
        name: clean(data.name),
        price: money(data.price),
        qty: +data.qty,
      });
      $("#custom-modal").hidden = true;
      form.reset();
    }
  });
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || (b.type === "submit" && b.form)) return;
  const d = b.dataset;
  guard(async () => {
    if (d.view) show(d.view);
    if (d.filter !== undefined) {
      filter = d.filter;
      renderCatalog();
    }
    if (d.add) pick(catalog.products.find((x) => x.id === d.add));
    if (d.plus) add({ ...cart[d.plus], qty: 1 });
    if (d.minus) {
      if (--cart[d.minus].qty === 0) cart.splice(+d.minus, 1);
      renderCart();
    }
    if (d.close !== undefined) {
      if (b.closest("#output")) {
        const link = $("#download");
        URL.revokeObjectURL(link.href);
        link.removeAttribute("href");
        $("#share").onclick = null;
      }
      if (b.closest("#payment-modal")) {
        if (pending && !fromHistory) {
          cart = [];
          renderCart();
          toast("Paiement en attente dans l’historique.");
        }
        resetTransfer();
      }
      closeModal(e);
    }
    if (d.edit) editProduct(d.edit);
    if (d.resume) await showTransfer(await get("sales", d.resume));
    if (d.pay === "transfer" && !pending) await showTransfer();
    if (d.pay === "cash" && !pending) showCash(true);
    if (d.export) await prepareFile(d.export);
    if (d.import) $("#" + d.import + "-file").click();
    switch (b.id) {
      case "custom-btn":
        openModal("#custom-modal");
        break;
      case "checkout-btn":
        resetTransfer();
        openModal("#payment-modal");
        break;
      case "confirm-transfer":
        await complete("transfer");
        break;
      case "cancel-payment":
        await complete("transfer", "cancelled");
        break;
      case "settings-btn":
        admin();
        break;
      case "new-product":
        editProduct();
        break;
      case "export-btn":
        openModal("#files");
        break;
    }
  });
});
$("#history-search").oninput = renderHistory;
$("#history-filter").onchange = renderHistory;
guard(init);
