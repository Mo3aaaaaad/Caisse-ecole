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
    const p = { ...catalogItem(raw), state: raw.state, photo: raw.photo };
    check(
      !seen.has(p.id) &&
        incomingCategories.has(p.category) &&
        (p.price === null || p.price <= 999999999) &&
        ["active", "off", "archived"].includes(p.state),
    );
    seen.add(p.id);
    p.photo = await importedPhoto(p.photo);
    const prev = existing.get(p.id);
    if (!prev) {
      next.products.push(p);
      changes.push("Ajout · " + p.name + " · " + (p.price===null ? "Prix à définir" : eur(p.price)));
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
          ? v===null ? "Prix à définir" : eur(v)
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
      const {added,conflicts}=await manage("import",{rows:obj.data});
      const result=added+" importée(s), "+(obj.data.length-added)+" ignorée(s), "+conflicts+" conflit(s).";
      $("#changes").textContent = result;
      $("#apply").hidden = true;
      $("#preview-title").textContent = "Fusion des ventes";
      openModal("#preview");
      await renderHistory();
    });
}
