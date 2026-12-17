// total reste le prix des articles, même pour les anciennes ventes.
const due = s => s.total + (s.donation ?? 0);
const collected = s => s.payment.status === "confirmed" ? due(s) : 0;

function report(rows) {
  const products = new Map(),
    categories = new Map(),
    sellers = new Map();
  const inc = (map, k, n) => map.set(k, (map.get(k) || 0) + n);
  const r = {
    cash: 0,
    cashGifts: 0,
    transferGifts: 0,
    giftCount: 0,
    received: 0,
    change: 0,
    legacyCash: 0,
    transfer: 0,
    pending: 0,
    cancelled: 0,
    sales: 0,
    categories,
    sellers,
  };
  for (const s of rows) {
    const { status, type } = s.payment;
    if (status !== "confirmed") {
      r[status] += due(s);
      continue;
    }
    if (s.donation > 0) {
      r.giftCount++;
      r[type + "Gifts"] += s.donation;
    }
    r.sales++;
    r[type] += s.total;
    if (type === "cash") {
      if (s.payment.received == null) r.legacyCash++;
      else {
        r.received += s.payment.received;
        r.change += s.payment.change;
      }
    }
    inc(sellers, s.seller, s.total);
    for (const i of s.items) {
      const category = i.category || "Non classé",
        key = JSON.stringify([i.id, i.name, category]);
      if (!products.has(key))
        products.set(key, {
          id: i.id,
          name: i.name,
          category,
          qty: 0,
          count: 0,
          value: 0,
          options: new Map(),
        });
      const p = products.get(key);
      p.qty += i.qty;
      p.value += i.price * i.qty;
      inc(categories, category, i.price * i.qty);
      if (i.option) {
        p.count += i.qty;
        inc(p.options, i.option, i.qty);
      }
    }
  }
  r.products = [...products.values()].sort((a, b) => b.qty - a.qty);
  for (const p of r.products)
    p.details = [...p.options].map(([k, v]) => v + " × " + k).join(", ");
  r.revenue = r.cash + r.transfer;
  r.donations = r.cashGifts + r.transferGifts;
  r.collected = r.revenue + r.donations;
  r.giftAverage = r.giftCount ? Math.round(r.donations / r.giftCount) : 0;
  r.average = r.sales ? Math.round(r.revenue / r.sales) : 0;
  return r;
}

// ZIP sans compression. Les tailles, CRC et positions sont calculés sur les octets UTF-8.
function zip(files) {
  const body = [],
    directory = [],
    encoder = new TextEncoder();
  let offset = 0,
    dirSize = 0;
  const u16 = (n) => [n & 255, (n >>> 8) & 255],
    u32 = (n) => [...u16(n), ...u16(n >>> 16)];
  for (const [path, xml] of files) {
    const name = encoder.encode(path),
      bytes = encoder.encode(xml);
    let crc = ~0;
    for (const b of bytes) {
      crc ^= b;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320);
    }
    const common = [
      ...u16(20),
      ...u16(2048),
      0,
      0,
      0,
      0,
      33,
      0,
      ...u32(~crc),
      ...u32(bytes.length),
      ...u32(bytes.length),
      ...u16(name.length),
      0,
      0,
    ];
    const header = new Uint8Array([80, 75, 3, 4, ...common, ...name]);
    const entry = new Uint8Array([
      80,
      75,
      1,
      2,
      20,
      0,
      ...common,
      ...new Array(10).fill(0),
      ...u32(offset),
      ...name,
    ]);
    body.push(header, bytes);
    directory.push(entry);
    offset += header.length + bytes.length;
    dirSize += entry.length;
  }
  return new Blob(
    [
      ...body,
      ...directory,
      new Uint8Array([
        80,
        75,
        5,
        6,
        0,
        0,
        0,
        0,
        ...u16(files.length),
        ...u16(files.length),
        ...u32(dirSize),
        ...u32(offset),
        0,
        0,
      ]),
    ],
    {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    },
  );
}
function workbook(rows) {
  const r = report(rows),
    amount = (c) => ({ c }),
    join = (s, fn) => s.items.map(fn).join("\n");
  const cashDetails = [
    ["Total des dons", amount(r.donations)],
    ["Dons en espèces", amount(r.cashGifts)],
    ["Dons par virement", amount(r.transferGifts)],
    ["Transactions avec don", r.giftCount],
    ["Don moyen", amount(r.giftAverage)],
    ["Total général encaissé", amount(r.collected)],
    ["Espèces reçues (ventes détaillées)", amount(r.received)],
    ["Monnaie rendue (ventes détaillées)", amount(r.change)],
    ["Ventes espèces sans détail du rendu", r.legacyCash],
  ];
  const sheets = [
    [
      "Historique",
      [42, 23, 20, 32, 14, 30, 18, 16, 30, 20, 21, 16, 23, 24, 24, 24, 40, 24, 22],
      [
        [
          "Identifiant",
          "Date et heure",
          "Vendeur",
          "Produits",
          "Quantités",
          "Suppléments",
          "Vente",
          "Paiement",
          "Statut",
          "Montant reçu",
          "Monnaie rendue",
          "Don",
          "Total encaissé",
          "Confirmation",
          "Annulation",
          "Annulée par", "Identifiant vendeur", "Correction", "Corrigée par",
        ],
        ...rows.map((s) => [
          s.id,
          new Date(s.timestamp).toLocaleString("fr-BE"),
          s.seller,
          join(s, (i) => i.name),
          join(s, (i) => i.qty),
          join(s, (i) =>
            i.option ? i.option + " (+" + eur(i.extra) + ")" : "—",
          ),
          amount(s.total),
          method(s.payment.type),
          status(s),
          s.payment.received == null ? "" : amount(s.payment.received),
          s.payment.change == null ? "" : amount(s.payment.change),
          amount(s.donation ?? 0),
          amount(collected(s)),
          s.payment.confirmedAt ? new Date(s.payment.confirmedAt).toLocaleString("fr-BE") : "",
          s.payment.cancelledAt ? new Date(s.payment.cancelledAt).toLocaleString("fr-BE") : "",
          s.payment.cancelledBy ?? "",s.sellerId??"",s.correctedAt?new Date(s.correctedAt).toLocaleString("fr-BE"):"",s.correctedBy??"",
        ]),
      ],
    ],
    [
      "Produits vendus",
      [32, 25, 16, 22, 24, 32],
      [
        [
          "Produit",
          "Catégorie",
          "Quantité vendue",
          "Nb de suppléments",
          "Chiffre d’affaires",
          "Détail des suppléments",
        ],
        ...r.products.map((p) => [
          p.name,
          p.category,
          p.qty,
          p.count,
          amount(p.value),
          p.details,
        ]),
      ],
    ],
    [
      "Comptabilité",
      [42, 24],
      [
        ["Sma3il Shop · Comptabilité", "Valeur"],
        ["Ventes en espèces hors dons", amount(r.cash)],
        ["Ventes par virement hors dons", amount(r.transfer)],
        ["En attente, dons compris", amount(r.pending)],
        ["Annulées, dons compris", amount(r.cancelled)],
        ["Chiffre d’affaires confirmé", amount(r.revenue)],
        ["Nombre de transactions", rows.length],
        ...cashDetails,
      ],
    ],
    [
      "Synthèse",
      [42, 36],
      [
        ["Sma3il Shop · Synthèse", "Valeur"],
        ["Chiffre d’affaires confirmé", amount(r.revenue)],
        ["Ventes confirmées", r.sales],
        ["Panier moyen", amount(r.average)],
        ["Produit le plus vendu", r.products[0]?.name || "—"],
        ...cashDetails,
        ...[
          ["Catégorie", r.categories],
          [
            "Paiement",
            [
              ["Espèces", r.cash],
              ["Virement", r.transfer],
            ],
          ],
          ["Vendeur", r.sellers],
        ].flatMap(([title, data]) => [
          [title, "CA confirmé"],
          ...[...data].map(([k, v]) => [k, amount(v)]),
        ]),
      ],
    ],
  ];
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const links = (items) =>
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    items
      .map(
        ([type, path], i) =>
          `<Relationship Id="rId${i + 1}" Type="${rel}/${type}" Target="${path}"/>`,
      )
      .join("") +
    "</Relationships>";
  const paths = sheets.map((_, i) => [
    "worksheet",
    "worksheets/sheet" + (i + 1) + ".xml",
  ]);
  paths.push(["styles", "styles.xml"]);
  return zip([
    [
      "[Content_Types].xml",
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        [...paths, ["sheet.main", "workbook.xml"]]
          .map(
            ([type, path]) =>
              `<Override PartName="/xl/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`,
          )
          .join("") +
        "</Types>",
    ],
    ["_rels/.rels", links([["officeDocument", "xl/workbook.xml"]])],
    ["xl/_rels/workbook.xml.rels", links(paths)],
    [
      "xl/workbook.xml",
      `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>${sheets.map(([name], i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    ],
    [
      "xl/styles.xml",
      `<styleSheet xmlns="${ns}"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00 &quot;€&quot;"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFBC4706"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ],
    ...sheets.map(([, widths, data], i) => [
      "xl/" + paths[i][1],
      `<worksheet xmlns="${ns}"><cols>${widths.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${data
        .map(
          (row, k) =>
            '<row r="' +
            (k + 1) +
            '">' +
            row
              .map((v, j) => {
                const addr = String.fromCharCode(65 + j) + (k + 1);
                if (typeof v === "object")
                  return `<c r="${addr}" s="2"><v>${(v.c / 100).toFixed(2)}</v></c>`;
                if (typeof v === "number")
                  return `<c r="${addr}"><v>${v}</v></c>`;
                return `<c r="${addr}" s="${!k || row[1] === "CA confirmé" ? 1 : 0}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
              })
              .join("") +
            "</row>",
        )
        .join("")}</sheetData></worksheet>`,
    ]),
  ]);
}

function salesBackup(data) {
  return new Blob([JSON.stringify({
    app: "Sma3il Shop", type: "sales",
    version: data.some(s => s.donation) ? 2 : 1,
    data: data.map(s => ({ ...s, donation: s.donation ?? 0, collected: collected(s) })),
  })], { type: "application/json" });
}

async function prepareFile(type) {
  const data =
    type === "catalog"
      ? catalog
      : (await all("sales")).sort((a, b) => a.timestamp - b.timestamp);
  if (type !== "catalog")
    check(data.length, "Historique vide. Aucune vente à exporter.");
  const excel = type === "xlsx";
  const blob = excel
    ? workbook(data)
    : type === "sales" ? salesBackup(data)
    : new Blob([JSON.stringify({app: "Sma3il Shop", type, version: 1, data})],
        { type: "application/json" });
  const file = new File(
    [blob],
    "Sma3il Shop - " +
      (type === "catalog" ? "catalogue" : "ventes") +
      "-" +
      new Date().toISOString().slice(0, 10) +
      (excel ? ".xlsx" : ".json"),
    { type: blob.type },
  );
  const link = $("#download");
  if (link.href) URL.revokeObjectURL(link.href);
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  $("#share").hidden = !navigator.canShare?.({ files: [file] });
  $("#share").onclick = () =>
    navigator.share({ files: [file] }).catch((e) => {
      if (e.name !== "AbortError")
        toast("Partage indisponible. Utilisez Télécharger.");
    });
  openModal("#output");
}
