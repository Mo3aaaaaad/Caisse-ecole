const $ = (s) => document.querySelector(s),
  eur = (c) =>
    (c / 100).toLocaleString("fr-BE", { style: "currency", currency: "EUR" }),
  uid = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
let config, cart = [];
function money(s) {
  check(/^\d{1,7}([.,]\d{1,2})?$/.test(s), "Prix invalide.");
  const [euros, cents = ""] = s.split(/[.,]/);
  const n = Number(euros) * 100 + Number(cents.padEnd(2, "0"));
  check(n > 0, "Prix nul.");
  return n;
}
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
  if (id === "historique") {
    $("#toast").classList.remove("show");
    renderHistory();
  } else clearTimeout(undoTimer);
  if (id === "stats") renderStats();
}
function openModal(id) {
  $(id).hidden = false;
}
function closeModal(e) {
  const b = e.target.closest("[data-close]");
  if (b) b.closest(".modal-backdrop").hidden = true;
}
function ticketAmount(s) {
  if (!s.donation) return `<strong>${eur(s.total)}</strong>`;
  const cancelled = s.payment.status === "cancelled";
  const caption = cancelled ? "Total annulé" :
    s.payment.status === "confirmed" ? "Total encaissé" : "Total prévu";
  return `<div class="receipt"><b class="heart">Don : +${eur(s.donation)}</b>
    <span>Vente : ${eur(s.total)}</span>
    <strong>${caption} : ${eur(due(s))}</strong></div>`;
}

const undoDialog = $("#undo-sale");
let undoTimer;

function undoAvailable(s, now) {
  const start = s?.payment.confirmedAt;
  return s?.payment.status === "confirmed" && (manager || (owns(s) && now >= start && now - start < undoWindow));
}

function undoControl(s) {
  if (s.payment.cancelledAt)
    return `<small class="undo-log">Annulée le ${new Date(s.payment.cancelledAt).toLocaleString("fr-BE")} · ${esc(s.payment.cancelledBy)}</small>`;
  if (!undoAvailable(s, Date.now())) return "";
  if(manager)return `<button class="secondary" data-correct="${esc(s.id)}">Corriger</button><button class="undo-action" data-undo="${esc(s.id)}">Annuler</button>`;
  return `<button class="undo-action" data-undo="${esc(s.id)}" data-until="${s.payment.confirmedAt + undoWindow}">
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2"/></svg>
    Annuler <span></span></button>`;
}

// Repartir de l'heure absolue, y compris au retour d'une suspension iOS.
function tickUndo() {
  clearTimeout(undoTimer);
  if (document.hidden || !$("#historique-view").classList.contains("active")) return;
  const now = Date.now();
  let next = Infinity;
  for (const button of document.querySelectorAll("[data-undo][data-until]")) {
    const ms = Number(button.dataset.until) - now;
    if (ms <= 0 || ms > undoWindow) {
      button.remove();
      continue;
    }
    const seconds = Math.ceil(ms / 1000);
    button.querySelector("span").textContent =
      Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    next = Math.min(next, ms - (seconds - 1) * 1000);
  }
  if (Number.isFinite(next)) undoTimer = setTimeout(tickUndo, next);
}

function resumeHistory() {
  if (!document.hidden && $("#historique-view").classList.contains("active")) renderHistory();
  else clearTimeout(undoTimer);
}
document.addEventListener("visibilitychange", resumeHistory);
window.addEventListener("pageshow", resumeHistory);

async function askUndo(id) {
  const s = await get("sales", id);
  check(undoAvailable(s, Date.now()), "Vente déjà annulée ou délai dépassé.");
  const amount = eur(due(s));
  $("#undo-question").textContent = "Voulez-vous vraiment annuler cette vente de " + amount + " ?";
  $("#undo-notice").textContent = s.payment.type === "cash"
    ? "Si nécessaire, restituez au client le montant effectivement encaissé, soit " + amount + "."
    : "Cette annulation ne rembourse pas le virement. Tout remboursement doit être effectué séparément.";
  undoDialog.dataset.id = id;
  undoDialog.showModal();
}

function markCancelled(s, now) {
  s.payment.status = "cancelled";
  s.payment.cancelledAt = now;
  s.payment.cancelledBy = config.seller;
}

async function confirmUndo() {
  if (!undoDialog.open) return;
  const id = undoDialog.dataset.id;
  undoDialog.close();
  try {
    if(manager){await manage("cancel",{id});return}
    await write("sales", (store, run) => {
      const req = store.get(id);
      req.onsuccess = () => run(() => {
        const now = Date.now();
        check(undoAvailable(req.result, now), "Vente déjà annulée ou délai dépassé.");
        markCancelled(req.result, now);
        store.put(req.result);
      });
    });
    toast("Vente annulée");
  } finally {
    await Promise.all([renderHistory(), renderStats()]);
  }
}

function renderHistory() {
  return all("sales").then((rows) => {
    const filter=$("#by-seller"), selected=filter.value;
    if(manager){
      filter.replaceChildren(new Option("Tous les vendeurs",""));
      for(const [id,name] of new Map(rows.map(s=>[s.sellerId,s.seller])))filter.add(new Option(name,id));
      filter.value=selected;
    }
    const q = $("#history-search").value.toLowerCase(),
      f = $("#history-filter").value;
    rows = rows
      .filter(
        (s) =>
          (!selected || s.sellerId===selected) && (f === "all" || s.payment.type === f || s.payment.status === f) &&
          (!q ||
            (s.id + s.seller + (s.payment.cancelledBy || "") + s.items.map((i) => label(i)).join(" "))
              .toLowerCase()
              .includes(q)),
      )
      .sort((a, b) => b.timestamp - a.timestamp);
    $("#history-list").innerHTML = rows.length
      ? rows
          .map(
            (s) =>
              `<div class="history-row"><div><strong>${s.items.map((i) => `${i.qty}× ${esc(label(i))}`).join(", ")}</strong><small>${new Date(s.timestamp).toLocaleString("fr-BE")}<br>Vendu par : ${esc(s.seller)}${s.correctedAt?"<br>Corrigée par "+esc(s.correctedBy)+" · "+new Date(s.correctedAt).toLocaleString("fr-BE"):""}<br>${esc(s.id)}${s.payment.received == null ? "" : `<br>Reçu : ${eur(s.payment.received)} · Rendu : ${eur(s.payment.change)}`}</small></div><span class="badge ${s.payment.type === "cash" ? "cash" : ""}">${method(s.payment.type) + " · " + status(s)}</span>${ticketAmount(s)}${s.payment.status === "pending" && (owns(s)||manager) ? `<button class="secondary" data-resume="${esc(s.id)}">Traiter le paiement</button>` : undoControl(s)}</div>`,
          )
          .join("")
      : `<div class="empty-state">Aucune vente trouvée.</div>`;
    tickUndo();
  });
}
const method = (t) => (t === "cash" ? "Espèces" : "Virement");
const status = (s) =>
  ({
    pending: "En attente",
    confirmed: "Confirmé manuellement",
    cancelled: "Annulée",
  })[s.payment.status];
function financialSummary(r, admin = false) {
  const values = [
    ...(admin ? [["Ventes", eur(r.revenue)], ["Ventes en espèces", eur(r.cash)],
      ["Ventes par virement", eur(r.transfer)]] : []),
    ["Dons en espèces", eur(r.cashGifts)],
    ["Dons par virement", eur(r.transferGifts)],
    ["Transactions avec don", r.giftCount],
    ["Don moyen", eur(r.giftAverage)],
    ["Total des dons", eur(r.donations)],
    ["Total général encaissé", eur(r.collected)],
  ];
  return '<div class="gift-heading heart">Dons et encaissements confirmés</div>' +
    values.map(([k,v]) => `<div class="breakdown-row"><span>${k}</span><b>${v}</b></div>`).join("");
}

async function renderStats() {
  const r = report(await all("sales"));
  for (const k of ["revenue", "average", "cash", "transfer"])
    $("#stat-" + k).textContent = eur(r[k]);
  $("#donation-stats").innerHTML = financialSummary(r);
  $("#stat-sales").textContent = r.sales;
  $("#stat-tender").textContent = "Reçu : " + eur(r.received);
  $("#stat-change").textContent = "Rendu : " + eur(r.change);
  $("#stat-legacy").textContent = r.legacyCash ? r.legacyCash + " sans détail du rendu" : "";
  // Réunir les variantes et les anciens noms d’un même article.
  const ranking = new Map();
  for (const p of r.products) {
    const key = !p.id || p.id.startsWith("custom-") ? JSON.stringify([p.name, p.category]) : p.id;
    if (!ranking.has(key)) ranking.set(key, { name: p.name, qty: 0, options: new Map() });
    const row = ranking.get(key);
    row.qty += p.qty;
    for (const [name, count] of p.options)
      row.options.set(name, (row.options.get(name) || 0) + count);
  }
  $("#product-stats").innerHTML =
    [...ranking.values()]
      .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, "fr"))
      .map((p, index) => {
        const details = [...p.options].map(([name, count]) => count + " × " + esc(name)).join(", ");
        return `<div class="breakdown-row"><span class="position">${index + 1}.</span><span class="article">${esc(p.name)}<small>${details}</small></span><b>${p.qty}</b></div>`;
      })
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
  $("#give-change").checked = false;
  if (visible) {
    $("#qr-error").textContent = "";
    $(".payment-modal").scrollTop = 0;
    updateCash();
  }
}

function parseCents(value) {
  const match = /^(\d{1,9})(?:[,.](\d{1,2}))?$/.exec(value.trim());
  return match ? Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0")) : null;
}
const decimal = cents => Math.floor(cents / 100) + "," + String(cents % 100).padStart(2, "0");

function updateCash() {
  const total = sum(cart);
  const raw = cashField.value.trim();
  const received = parseCents(raw);
  const available = received === null ? 0 : received - total;
  const toggle = $("#give-change");
  $("#cash-gift").hidden = available <= 0;
  if (available <= 0) toggle.checked = false;
  $("#gift-edit").hidden = !toggle.checked;
  const donation = toggle.checked ? parseCents($("#cash-donation").value) : 0;
  const invalidGift = toggle.checked && (!donation || donation > available);
  const change = available - (donation ?? 0);
  $("#cash-total").textContent = eur(total);
  $("#cash-collected").textContent = invalidGift ? "—" : eur(total + donation);
  $("#cash-result").classList.toggle("short", !!raw && (invalidGift || received === null || change < 0));
  $("#cash-label").textContent = !raw ? "Monnaie à rendre"
    : received === null ? "Saisissez un montant valide."
    : invalidGift ? "Don autorisé : de 0,01 € à " + eur(available)
    : change < 0 ? "Montant manquant"
    : change === 0 ? "Aucune monnaie à rendre" : "Monnaie à rendre";
  $("#cash-change").textContent = !raw || invalidGift ? "—" : change ? eur(Math.abs(change)) : "";
  const valid = total > 0 && received !== null && change >= 0 && !invalidGift;
  $("#confirm-cash").disabled = !valid;
  return valid ? { received, change, donation } : null;
}

function allChange() {
  $("#cash-donation").value = decimal(parseCents(cashField.value) - sum(cart));
  updateCash();
}
$("#give-change").onchange = e => e.target.checked ? allChange() : updateCash();
$("#give-all").onclick = allChange;
$("#cash-donation").oninput = updateCash;
function receivedChanged() {
  // Un nouveau montant reçu demande un nouveau consentement.
  $("#give-change").checked = false;
  updateCash();
}
cashField.addEventListener("input", receivedChanged);
$(".cash-keys").addEventListener("click", (event) => {
  const key = event.target.closest("[data-tender]")?.dataset.tender;
  if (!key || busy) return;
  cashField.value = decimal(key === "exact" ? sum(cart) : Number(key));
  receivedChanged();
});

function resetTransfer() {
  showCash(false);
  paymentHeading.classList.remove("heart");
  $("#bank-gift").hidden = true;
  $("#bank-custom").hidden = true;
  $("#bank-donation").value = "";
  $("#bank-breakdown").textContent = "";
  $("#confirm-transfer").disabled = false;
  document.querySelectorAll("[data-gift]").forEach(b => b.removeAttribute("aria-pressed"));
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

function showTransfer(sale) {
  resetTransfer();
  fromHistory = !!sale;
  openModal("#payment-modal");
  $(".payment-modal").scrollTop = 0;
  $(".pay-options").hidden = true;
  if (!sale) {
    paymentHeading.textContent = "Souhaitez-vous faire un don ?";
    paymentHeading.classList.add("heart");
    $("#bank-gift").hidden = false;
    $("#bank-breakdown").textContent = "Panier : " + eur(sum(cart));
    return;
  }
  pending = sale;
  paymentHeading.textContent = "Virement en attente";
  $("#qr-canvas").hidden = $(".transfer-details").hidden = true;
  $("#qr-error").textContent = sale.seller + " · " + eur(due(sale)) +
    (sale.donation ? " dont " + eur(sale.donation) + " de don" : "") +
    " · " + sale.id + " — " + sale.items.map(i => i.qty + "× " + label(i)).join(", ");
  $("#qr-area").hidden = $("#cancel-payment").hidden = false;
}

// Sérialiser les modifications pour ne créer qu'une seule vente en attente.
// Ne montrer le QR que si le montant associé est effectivement enregistré.
let qrQueue = Promise.resolve(), revision = 0;
function refreshQR(donation) {
  const request = ++revision;
  const total = sum(cart);
  $("#confirm-transfer").disabled = true;
  $("#qr-canvas").hidden = $(".transfer-details").hidden = true;
  $("#bank-breakdown").textContent = "Panier : " + eur(total);
  $("#qr-error").textContent = "";
  if (donation === null || total + donation > 99999999999) {
    $("#qr-error").textContent = "Saisissez un don valide ou choisissez Aucun don.";
    return;
  }
  $("#bank-breakdown").textContent += " · Don : " + eur(donation);
  qrQueue = qrQueue.then(async () => {
    if (request !== revision) return;
    const sale = pending ? { ...pending, donation } : snapshot("transfer", "pending", donation);
    const amount = due(sale);
    EPC.draw($("#qr-canvas"), EPC.payload(config, amount));
    await write("sales", (t, run) => {
      if (!pending) return t.add(sale);
      const req = t.get(sale.id);
      req.onsuccess = () => run(() => {
        check(req.result?.payment.status === "pending", "Vente déjà traitée.");
        t.put(sale);
      });
    });
    pending = sale;
    $("#qr-area").hidden = $("#cancel-payment").hidden = false;
    if (request !== revision) return;
    $("#qr-amount").textContent = eur(amount);
    $("#qr-beneficiary").textContent = "Bénéficiaire : " + config.beneficiary;
    $("#qr-iban").textContent = "IBAN : " + config.iban.match(/.{1,4}/g).join(" ");
    $("#qr-canvas").hidden = $(".transfer-details").hidden = false;
    $("#confirm-transfer").disabled = false;
  }).catch(() => {
    if (request === revision) $("#qr-error").textContent = "QR indisponible. Vérifiez le montant et le stockage local.";
  });
}

$(".gift-keys").onclick = event => {
  const button = event.target.closest("[data-gift]");
  if (!button || busy) return;
  document.querySelectorAll("[data-gift]").forEach(b => b.setAttribute("aria-pressed", b === button));
  const custom = button.dataset.gift === "custom";
  $("#bank-custom").hidden = !custom;
  if (custom) {
    $("#bank-donation").focus();
    $("#bank-donation").select();
    refreshQR(parseCents($("#bank-donation").value) || null);
  } else refreshQR(Number(button.dataset.gift));
};
$("#bank-donation").oninput = e => {
  if (!busy) refreshQR(parseCents(e.target.value) || null);
};

function snapshot(type, status, donation = 0) {
  check(cart.length > 0, "Panier vide.");
  return {
    id: uid(),
    seller: config.seller,
    sellerId: account.id,
    timestamp: Date.now(),
    items: structuredClone(cart),
    total: sum(cart),
    donation,
    payment: { type, status },
  };
}
async function complete(type, state = "confirmed") {
  if ($("#payment-modal").hidden) return;
  if (type === "cash") {
    if (pending || $("#cash-form").hidden) return;
    const tender = updateCash();
    if (!tender) return;
    const { donation, received, change } = tender;
    const sale = snapshot(type, state, donation);
    Object.assign(sale.payment, { received, change, confirmedAt: sale.timestamp });
    $("#confirm-cash").disabled = true;
    cashField.disabled = true;
    try {
      await write("sales", (t) => t.add(sale));
    } finally {
      cashField.disabled = false;
      updateCash();
    }
  } else {
    await qrQueue;
    if (!pending || (state === "confirmed" && $("#confirm-transfer").disabled)) return;
    const id = pending.id;
    await write("sales", (t, run) => {
      const req = t.get(id);
      req.onsuccess = () =>
        run(() => {
          const sale = req.result;
          check(sale?.payment.status === "pending", "Vente déjà traitée.");
          if (state === "confirmed") {
            sale.payment.status = state;
            sale.payment.confirmedAt = Date.now();
          } else markCancelled(sale, Date.now());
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
  refreshLocal();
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
  await connectShop();
}
function start() {
  $("#app").hidden = false;
  $("#setup-modal").hidden = true;
  $("#seller-chip").textContent = account.name;
  renderCatalog();
  renderCart();
}
document.addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target;
  guard(async () => {
    if (form.id === "cash-form") return complete("cash");
    const data = Object.fromEntries(new FormData(form));
    if (form.id === "setup-form") return bankChange(data);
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
    if(d.correct)return correctSale(d.correct);
    if(!manager && (d.export||d.import||b.closest("#admin, #editor")||b.id==="settings-btn"))return;
    if (d.move) return moveProduct(d.move, Number(d.step));
    if (b.id==="remove-product") return removeProduct();
    if (d.undo) return askUndo(d.undo);
    if (b.id === "undo-back") return undoDialog.close();
    if (b.id === "undo-confirm") return confirmUndo();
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
        await qrQueue;
        if (pending && !fromHistory) {
          cart = [];
          renderCart();
          toast("Paiement en attente dans l’historique.");
        }
        resetTransfer();
      }
      closeModal(e);
      if(b.closest("#payment-modal, #admin, #choice")) refreshLocal();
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
        catalog=shared.catalog;
        renderCatalog();
        $("#admin").dataset.version=shared.version;
        admin();
        $("#admin-totals").innerHTML = financialSummary(report(await all("sales")), true);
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
