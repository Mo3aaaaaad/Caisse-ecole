function identifier(id) {
  check(typeof id === "string" && /^[a-zA-Z0-9._-]{1,100}$/.test(id));
  return id;
}
function integer(n, max = 99999999999, min = 1) {
  check(Number.isSafeInteger(n) && n >= min && n <= max);
  return n;
}
function item(raw) {
  const { id, name, price, category, extra = 0, option = "" } = raw;
  check(extra ? clean(option) === option : option === "");
  return {
    id: identifier(id),
    name: clean(name),
    category: clean(category ?? "Non classé"),
    price: integer(price),
    extra: integer(extra, 999999999, 0),
    option,
  };
}
const undoWindow = 180000;

function sale(raw) {
  const {
    id,
    seller,
    timestamp,
    items,
    total,
    payment: { type, status },
  } = raw;
  check(
    ["cash", "transfer"].includes(type) &&
      ["confirmed", "pending", "cancelled"].includes(status) &&
      !(status === "pending" && type === "cash"),
  );
  check(Array.isArray(items) && items.length);
  const lines = items.map((i) => {
    const line = item(i);
    check(line.extra < line.price);
    return { ...line, qty: integer(i.qty, 999) };
  });
  check(sum(lines) === integer(total));
  const donation = integer(raw.donation === undefined ? 0 : raw.donation, 99999999999 - total, 0);
  if ("collected" in raw)
    check(raw.collected === (status === "confirmed" ? total + donation : 0),
      "Total encaissé incohérent.");
  const payment = { type, status };
  const { confirmedAt, cancelledAt, cancelledBy } = raw.payment;
  if (confirmedAt !== undefined) {
    check(status !== "pending");
    payment.confirmedAt = integer(confirmedAt, 8640000000000000, timestamp);
    if (type === "cash") check(confirmedAt === timestamp);
  }
  if (cancelledAt !== undefined || cancelledBy !== undefined) {
    check(status === "cancelled" && (type === "transfer" || confirmedAt !== undefined));
    payment.cancelledAt = integer(cancelledAt, 8640000000000000, confirmedAt ?? timestamp);
    payment.cancelledBy = clean(cancelledBy);
    if (confirmedAt !== undefined) check(cancelledAt - confirmedAt < undoWindow);
  } else check(status !== "cancelled" || confirmedAt === undefined);
  // Les anciennes ventes en espèces n'ont aucun de ces deux champs.
  if ("received" in raw.payment || "change" in raw.payment) {
    check(type === "cash");
    payment.received = integer(raw.payment.received);
    payment.change = integer(raw.payment.change, 99999999999, 0);
    check(payment.received - total - donation === payment.change, "Rendu de monnaie incohérent.");
  }
  return {
    id: identifier(id),
    seller: clean(seller),
    timestamp: integer(timestamp, 8640000000000000),
    items: lines,
    total,
    donation,
    payment,
  };
}
// Une annulation vérifiée prime uniquement sur sa propre version antérieure.
function supersedes(cancelled, previous) {
  const { cancelledAt, cancelledBy, ...payment } = cancelled.payment;
  if (!cancelledAt || previous.payment.status === "cancelled") return false;
  if (previous.payment.status === "pending") delete payment.confirmedAt;
  else if (!payment.confirmedAt) return false;
  payment.status = previous.payment.status;
  return JSON.stringify({ ...cancelled, payment }) === JSON.stringify(previous);
}

function mergeSales(incoming) {
  const rows = incoming.map(sale);
  return write("sales", (t, run) => {
    const req = t.getAll();
    req.onsuccess = () =>
      run(() => {
        const seen = new Map(req.result.map((s) => [s.id, s]));
        let added = 0,
          conflicts = [];
        for (const s of rows) {
          if (seen.has(s.id)) {
            const local = sale(seen.get(s.id));
            if (supersedes(s, local)) {
              t.put(s);
              seen.set(s.id, s);
              added++;
            } else if (!supersedes(local, s) && JSON.stringify(local) !== JSON.stringify(s)) {
              conflicts.push(s.id);
            }
          } else {
            t.add(s);
            seen.set(s.id, s);
            added++;
          }
        }
        return (
          added +
          " importée(s), " +
          (rows.length - added) +
          " ignorée(s). " +
          conflicts.length +
          " conflit(s)." +
          (conflicts.length
            ? " Identifiants conservés : " + conflicts.join(", ")
            : "")
        );
      });
  });
}
// Les catalogues Sma3il Shop contiennent des JPEG réduits. Contrôler leur taille
// avant le décodage et retirer les métadonnées des images importées.
async function importedPhoto(value) {
  if (value === "") return "";
  const prefix = "data:image/jpeg;base64,";
  check(typeof value === "string" && value.length < 2000000 && value.startsWith(prefix));
  const encoded = value.slice(prefix.length);
  check(!/[^a-zA-Z0-9+/=]/.test(encoded));
  const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  check(view.getUint16(0) === 0xffd8 && view.getUint16(bytes.length - 2) === 0xffd9);
  let dimensions = false, metadata = false;
  for (let offset = 2; offset < bytes.length;) {
    check(bytes[offset] === 255);
    const marker = bytes[offset + 1];
    if (marker === 0xda) break;
    const length = view.getUint16(offset + 2);
    check(length >= 2 && offset + 2 + length <= bytes.length);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      check(!dimensions && length >= 8);
      integer(view.getUint16(offset + 5), 640);
      integer(view.getUint16(offset + 7), 640);
      dimensions = true;
    }
    if (marker === 0xfe || (marker >= 0xe1 && marker <= 0xef)) metadata = true;
    offset += 2 + length;
  }
  check(dimensions);
  const img = new Image();
  img.src = value;
  await img.decode();
  check(img.naturalWidth <= 640 && img.naturalHeight <= 640);
  return metadata ? resizedPhoto(img) : value;
}
async function preview(data) {
  check(Array.isArray(data.categories) && Array.isArray(data.products));
  check(data.categories.length <= 1000 && data.products.length <= 10000);
  const incomingCategories = new Set(data.categories);
  check(incomingCategories.size === data.categories.length);
  const next = structuredClone(catalog),
    seen = new Set(),
    existing = new Map(next.products.map(p => [p.id, p])),
    changes = [];
  for (const c of data.categories) {
    check(clean(c) === c);
    if (!next.categories.includes(c)) {
      next.categories.push(c);
      changes.push("Catégorie ajoutée · " + c);
    }
  }
  for (const raw of data.products) {
    const p = { ...item(raw), state: raw.state, photo: raw.photo };
    check(
      !seen.has(p.id) &&
        incomingCategories.has(p.category) &&
        p.price <= 999999999 &&
        ["active", "off", "archived"].includes(p.state),
    );
    seen.add(p.id);
    p.photo = await importedPhoto(p.photo);
    const prev = existing.get(p.id);
    if (!prev) {
      next.products.push(p);
      changes.push("Ajout · " + p.name + " · " + eur(p.price));
    } else {
      const fields = {
        name: "Nom",
        price: "Prix",
        category: "Catégorie",
        extra: "Supplément",
        option: "Option",
        photo: "Photo",
        state: "Disponibilité",
      };
      const showValue = (k, v) =>
        ["price", "extra"].includes(k)
          ? eur(v)
          : k === "state"
            ? { active: "Disponible", off: "Rupture", archived: "Archivé" }[v]
            : v;
      const changed = Object.keys(fields)
        .filter((k) => prev[k] !== p[k])
        .map(
          (k) =>
            fields[k] +
            (k === "photo"
              ? " remplacée"
              : " " + showValue(k, prev[k]) + " → " + showValue(k, p[k])),
        );
      if (changed.length) changes.push(prev.name + " · " + changed.join(", "));
      Object.assign(prev, p);
    }
  }
  $("#preview-title").textContent = "Aperçu de l’import";
  $("#changes").textContent = changes.join("\n") || "Catalogue identique.";
  $("#apply").hidden = !changes.length;
  $("#apply").onclick = () =>
    guard(async () => {
      await saveCatalog(next);
      $("#preview").hidden = true;
      toast("Catalogue enregistré.");
    });
  openModal("#preview");
}
for (const type of ["sales", "catalog"]) {
  document.getElementById(type + "-file").onchange = (e) =>
    guard(async () => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      check(file.size <= 64 * 1024 * 1024, "Import limité à 64 Mio par fichier.");
      let obj;
      try {
        obj = JSON.parse(await file.text());
      } catch {
        throw Error("Fichier JSON illisible.");
      }
      check(
        (obj.version === 1 || (type === "sales" && obj.version === 2)) && obj.type === type,
        "Format JSON incompatible.",
      );
      if (type === "catalog") return preview(obj.data);
      check(Array.isArray(obj.data));
      const result = await mergeSales(obj.data);
      $("#changes").textContent = result;
      $("#apply").hidden = true;
      $("#preview-title").textContent = "Fusion des ventes";
      openModal("#preview");
      await renderHistory();
    });
}
