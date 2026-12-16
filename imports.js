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
  check(extra ? clean(option) : option === "");
  return {
    id: identifier(id),
    name: clean(name),
    category: clean(category ?? "Non classé"),
    price: integer(price),
    extra: integer(extra, 999999999, 0),
    option,
  };
}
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
      ["confirmed", "pending", "cancelled"].includes(status),
  );
  check(Array.isArray(items) && items.length);
  const lines = items.map((i) => ({ ...item(i), qty: integer(i.qty, 999) }));
  check(sum(lines) === integer(total));
  return {
    id: identifier(id),
    seller: clean(seller),
    timestamp: integer(timestamp, 8640000000000000),
    items: lines,
    total,
    payment: { type, status },
  };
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
            if (JSON.stringify(sale(seen.get(s.id))) !== JSON.stringify(s))
              conflicts.push(s.id);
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
async function preview(data) {
  check(Array.isArray(data.categories) && Array.isArray(data.products));
  const next = structuredClone(catalog),
    seen = new Set(),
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
        data.categories.includes(p.category) &&
        ["active", "off", "archived"].includes(p.state),
    );
    seen.add(p.id);
    check(typeof p.photo === "string" && p.photo.length < 2000000);
    if (p.photo) {
      check(/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(p.photo));
      const img = new Image();
      img.src = p.photo;
      await img.decode();
      check(img.width <= 640 && img.height <= 640);
    }
    const prev = next.products.find((x) => x.id === p.id);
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
      const obj = JSON.parse(await file.text());
      check(
        obj.version === 1 && obj.type === type,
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
