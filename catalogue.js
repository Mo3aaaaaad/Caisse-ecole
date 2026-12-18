const categories = ["Sucré", "Salé", "Boissons", "Porte-clés"];
const official = [
  ["crepe", "Crêpe", 100, 0, 50],
  ["pancake", "Pancake", 100, 0, 50],
  ["pop", "Cake pop", 150, 0],
  ["59e914fa-b602-45b8-bb1d-81b199b9b795", "Profiteroles", 200, 0],
  ["brownies", "Brownies (2 pièces)", 400, 0],
  ["cookies", "Cookies", 350, 0],
  ["bonbons", "Bonbons", 200, 0],
  ["tarte", "Tarte aux pommes", 200, 0],
  ["roll", "Cinnamon roll", 450, 0],
  ["cake", "Cake au chocolat", 200, 0],
  ["baghrir", "Baghrir", 100, 0],
  ["gaufre", "Gaufre", 300, 0, 50],
  ["burger", "Mini burger", 350, 1],
  ["croque", "Croque-monsieur", 200, 1],
  ["feuillete", "Feuilleté fromage et miel", 200, 1],
  ["chips", "Chips", 120, 1],
  ["bissap", "Bissap", 180, 2],
  ["eau", "Eau", 80, 2],
  ["capri", "Capri-Sun", 100, 2],
  ["oasis", "Oasis", 180, 2],
  ["the", "Thé marocain", 100, 2],
  ["chocolat", "Chocolat chaud", 150, 2],
  ["porte-cles", "Porte-clés personnalisés", null, 3],
].map(([id, name, price, c, extra = 0]) => ({
  id,
  name,
  price,
  category: categories[c],
  extra,
  option: extra ? "Topping" : "",
  state: price === null ? "off" : "active",
  photo: "",
}));

function seed(saved) {
  const products = saved?.products.slice() || [];
  for (const item of official)
    if (!products.some((p) => p.id === item.id)) products.push({ ...item });
  return {
    categories: [...new Set([...categories, ...(saved?.categories || [])])],
    products,
  };
}
let catalog,
  filter = "",
  editing;
const imageFor = (p) =>
  (typeof p.photo === "string" && p.photo.startsWith("data:image/jpeg;base64,") && p.photo) ||
  (p.id === "59e914fa-b602-45b8-bb1d-81b199b9b795" ? "images/profiteroles.svg" :
   p.id === "porte-cles" ? "images/porte-cles.svg" :
   p.id === "tiramisu" || official.some((i) => i.id === p.id)
    ? "images/" + p.id + ".webp"
    : "icon-192.png");
function renderCatalog() {
  const available = catalog.products.filter((p) => p.state === "active");
  const filters = [
    "",
    ...catalog.categories.filter((c) =>
      available.some((p) => p.category === c),
    ),
  ];
  if (!filters.includes(filter)) filter = "";
  $("#categories").innerHTML = filters
    .map(
      (c) =>
        `<button data-filter="${esc(c)}" aria-pressed="${filter === c}">${esc(c || "Tout")}</button>`,
    )
    .join("");
  $("#catalog").innerHTML = available
    .filter((p) => !filter || filter === p.category)
    .map(
      (p) =>
        `<button class="product-card" data-add="${esc(p.id)}"><img class="product-art" alt="" src="${esc(imageFor(p))}"><b>${esc(p.name)}</b><small>${eur(p.price)}</small></button>`,
    )
    .join("");
}
function pick(p, extra) {
  if (p.extra && extra === undefined) {
    $("#choice-name").textContent = p.name;
    $("#plain").textContent = "Nature · " + eur(p.price);
    $("#plus").textContent =
      p.option + " (+" + eur(p.extra) + ") · " + eur(p.price + p.extra);
    $("#plain").onclick = () => pick(p, false);
    $("#plus").onclick = () => pick(p, true);
    openModal("#choice");
    return;
  }
  $("#choice").hidden = true;
  add({
    id: p.id,
    category: p.category,
    name: p.name,
    price: p.price + (extra ? p.extra : 0),
    option: extra ? p.option : "",
    extra: extra ? p.extra : 0,
  });
}
function admin() {
  if (!manager) return;
  const active = catalog.products.filter(p => p.state !== "archived");
  const archived = catalog.products.filter(p => p.state === "archived");
  const edit = p => `<button data-edit="${esc(p.id)}"><span>${esc(p.name)}<small>${esc(p.category)} · ${p.price===null && p.state==="off" ? "À compléter" : {active:"Disponible",off:"Rupture",archived:"Archivé"}[p.state]}</small></span>${p.price===null ? "Prix à définir" : eur(p.price)}</button>`;
  const arrow = (p, step, disabled) => `<button data-move="${esc(p.id)}" data-step="${step}" aria-label="${step < 0 ? "Monter" : "Descendre"} ${esc(p.name)}" ${disabled ? "disabled" : ""}>${step < 0 ? "↑" : "↓"}</button>`;
  $("#products").innerHTML = active.map((p,i) =>
    `<div class="product-order">${edit(p)}${arrow(p,-1,i===0)}${arrow(p,1,i===active.length-1)}</div>`
  ).join("") + (archived.length ? `<details><summary>Produits archivés (${archived.length})</summary>${archived.map(edit).join("")}</details>` : "");
  openModal("#admin");
}
async function moveProduct(id, step) {
  if (!manager || Math.abs(step)!==1) return;
  const next = structuredClone(catalog);
  const list = next.products;
  const i = list.findIndex(p => p.id===id && p.state!=="archived");
  if (i<0) return;
  let j = i+step;
  while (list[j]?.state==="archived") j+=step;
  if (!list[j]) return;
  [list[i],list[j]]=[list[j],list[i]];
  await saveCatalog(next);
  Array.from($("#products").querySelectorAll("[data-edit]")).find(b => b.dataset.edit===id)?.scrollIntoView({block:"nearest"});
}
async function removeProduct() {
  if (!manager || !editing || editing.state==="archived") return;
  if (!confirm("Supprimer « "+editing.name+" » de la caisse sur tous les appareils ? Les ventes seront conservées et le produit pourra être restauré.")) return;
  const next = structuredClone(catalog);
  next.products.find(p => p.id===editing.id).state="archived";
  await saveCatalog(next);
  $("#editor").hidden=true;
}
function editProduct(id) {
  if (!manager) return;
  editing = catalog.products.find((x) => x.id === id);
  $("#remove-product").hidden = !editing || editing.state==="archived";
  const form = $("#product-form"),
    f = form.elements;
  form.reset();
  $("#edit-title").textContent = editing
    ? "Modifier le produit"
    : "Ajouter un produit";
  f.category.innerHTML =
    catalog.categories.map((c) => "<option>" + esc(c) + "</option>").join("") +
    '<option value="">Nouvelle catégorie…</option>';
  f.category.onchange = () => {
    f.newCategory.hidden = !!f.category.value;
    f.newCategory.required = !f.category.value;
  };
  if (editing) {
    for (const key of ["name", "option", "category", "state"])
      f[key].value = editing[key];
    if (editing.price===null && editing.state==="off") f.state.value="active";
    for (const key of ["price", "extra"])
      f[key].value = editing[key] ? (editing[key] / 100).toFixed(2) : "";
  }
  f.category.onchange();
  openModal("#editor");
}
async function photo(file) {
  if (!file.size) return editing?.photo || "";
  check(
    file.size <= 15000000 &&
      file.type.startsWith("image/") &&
      !file.type.includes("svg"),
    "Photo invalide ou trop lourde (15 Mo max).",
  );
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode();
    return resizedPhoto(img);
  } finally {
    URL.revokeObjectURL(img.src);
  }
}
function resizedPhoto(img) {
  const canvas = document.createElement("canvas"),
    s = Math.min(1, 640 / Math.max(img.width, img.height));
  canvas.width = Math.max(1, Math.round(img.width * s));
  canvas.height = Math.max(1, Math.round(img.height * s));
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}
async function saveCatalog(next) {
  await manage("catalog",{catalog:next,version:+$("#admin").dataset.version});
  $("#admin").dataset.version=shared.version;
  catalog = next;
  renderCatalog();
  admin();
}
async function submitProduct(form) {
  const data = Object.fromEntries(new FormData(form));
  const extra = data.extra ? money(data.extra) : 0;
  const product = {
    id: editing?.id || uid(),
    name: clean(data.name),
    price: money(data.price),
    category: clean(data.category || data.newCategory),
    extra,
    option: extra ? clean(data.option || "Topping") : "",
    state: data.state,
    photo: await photo(data.photo),
  };
  check(!data.option || extra, "Précisez le prix du supplément.");
  const next = structuredClone(catalog);
  if (!next.categories.includes(product.category))
    next.categories.push(product.category);
  if (editing)
    next.products[next.products.findIndex((x) => x.id === editing.id)] =
      product;
  else next.products.push(product);
  await saveCatalog(next);
  $("#editor").hidden = true;
}
if(typeof module!=="undefined") module.exports=seed;
