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
const sum = (items) => items.reduce((a, x) => a + x.qty * x.price, 0);
function identifier(id) {
  check(typeof id === "string" && /^[a-zA-Z0-9._-]{1,100}$/.test(id));
  return id;
}
function integer(n, max = 99999999999, min = 1) {
  check(Number.isSafeInteger(n) && n >= min && n <= max);
  return n;
}
function item(raw, allowUnsetPrice = false) {
  const { id, name, price, category, extra = 0, option = "" } = raw;
  check(extra ? clean(option) === option : option === "");
  return {
    id: identifier(id),
    name: clean(name),
    category: clean(category ?? "Non classé"),
    price: allowUnsetPrice === true && price === null ? null : integer(price),
    extra: integer(extra, 999999999, 0),
    option,
  };
}
function catalogItem(raw) {
  const data = item(raw, true);
  check(data.price !== null || ["off","archived"].includes(raw.state));
  return data;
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
    if (raw.payment.admin === true) payment.admin = true;
    else if (confirmedAt !== undefined) check(cancelledAt - confirmedAt < undoWindow);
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

if (typeof module !== "undefined") module.exports={sale, clean, integer, identifier, check, sum, item, catalogItem};
