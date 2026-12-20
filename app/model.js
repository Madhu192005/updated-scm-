const state = (p) => !p.qty ? "Out of stock" : p.qty <= p.min ? "Low stock" : "In stock";
const waiting = (p) => p.order ? p.order.qty - p.order.received : 0;
const suggest = (p) => Math.max(0, p.target - p.qty - waiting(p));
const day = (d = /* @__PURE__ */ new Date()) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
const overdue = (p) => !!p.order && p.order.due < day();
class Invalid extends Error {
}
function check(x, msg) {
  if (!x) throw new Invalid(msg);
}
function clean(v, title, limit = 90) {
  check(typeof v === "string" && v.trim() && v.trim().length <= limit && !/[\u0000-\u001f]/.test(v), "Enter a valid " + title + " (up to " + limit + " characters).");
  return v.trim();
}
function units(v, zero = false) {
  check(typeof v === "number" && Number.isSafeInteger(v) && v >= (zero ? 0 : 1) && v <= 9999999, "Enter a whole number between " + (zero ? 0 : 1) + " and 9,999,999.");
  return v;
}
function code(s) {
  const k = clean(s, "part code", 48).toUpperCase();
  check(/^[A-Z0-9][A-Z0-9._/-]*$/.test(k), "Use letters, digits, hyphen, dot, slash or underscore in the part code.");
  return k;
}
function apply(old, input, role, now) {
  const kind = String(input.kind), sku = code(input.sku);
  check(old ? old.sku === sku && kind !== "Add" : kind === "Add", old ? "Code already exists." : "Unknown part.");
  check(role !== "staff" || ["Issue", "Receive"].includes(kind), "Manager permission required.");
  const p = old ? structuredClone(old) : { sku, version: 0, qty: 0, min: 0, target: 1, name: "", bin: "", critical: false, order: null, checked: null, variance: null, emptySince: null };
  let note = "";
  switch (kind) {
    case "Add":
    case "Edit":
      p.name = clean(input.name, "part name");
      p.bin = clean(input.bin, "bin", 40);
      p.min = units(input.min, true);
      p.target = units(input.target);
      check(p.target > p.min, "Target must be higher than minimum.");
      p.critical = input.critical === true;
      if (!old) p.qty = units(input.qty, true);
      note = old ? "Updated part settings" : "Opening balance";
      break;
    case "Delete":
      check(role === "owner" || role === "manager", "Manager permission required.");
      check(!p.order && !p.request, "Resolve the open order or restock request before deleting this part.");
      note = "Deleted " + p.name;
      p.qty = 0;
      break;
    case "Issue": {
      const qty = units(input.qty);
      check(qty <= p.qty, "Insufficient stock. Check the latest balance.");
      p.qty -= qty;
      note = clean(input.note, "work order or reason", 160);
      break;
    }
    case "Count": {
      const actual = units(input.qty, true);
      p.variance = actual - p.qty;
      p.checked = now;
      p.qty = actual;
      note = clean(input.note, "count reference", 160);
      break;
    }
    case "Request": {
      check(!p.request && !p.order,'A request or an order is already open.');
      p.request={qty:units(input.qty),note:clean(input.note,'request reason',160),created:now};
      note='Requested '+p.request.qty+' · '+p.request.note;
      break;
    }
    case "Reject": {
      check(p.request,'No purchase request exists.');
      note='Rejected '+p.request.qty+' · '+clean(input.note,'reason',160);
      p.request=null;
      break;
    }
    case "Order": {
      check(!p.order, "A restock order is already open.");
      const due = clean(input.due, "delivery date", 10);
      check(/^\d{4}-\d{2}-\d{2}$/.test(due) && Number.isFinite(Date.parse(due)) && new Date(due).toISOString().slice(0, 10) === due, "Invalid delivery date.");
      p.order = { qty: units(input.qty), received: 0, due, ref: clean(input.ref, "order number", 48), supplier: clean(input.supplier, "supplier"), opened: now, deliveries: [] };
      p.request=null;
      note = p.order.ref + " \xB7 " + p.order.supplier + " \xB7 " + p.order.qty + " due " + due;
      break;
    }
    case "Cancel":
      check(p.order, "No order to close.");
      note = p.order.ref + " \xB7 " + waiting(p) + " cancelled \xB7 " + clean(input.note, "reason", 160);
      p.order = null;
      break;
    case "Receive": {
      const o = p.order;
      check(o, "Select an open order before receiving.");
      const accepted = units(input.qty, true), rejected = units(input.rejected, true);
      check(accepted + rejected > 0 && accepted + rejected <= waiting(p), "Total delivery must be positive and within the outstanding quantity.");
      const reference = clean(input.note, "delivery reference", 80).toUpperCase();
      check(!o.deliveries.includes(reference), "This delivery reference was already recorded on this order.");
      o.deliveries.push(reference);
      note = o.ref + " \xB7 " + accepted + " accepted \xB7 " + rejected + " rejected \xB7 " + reference + (rejected ? " \xB7 " + clean(input.reason, "rejection reason", 160) : "");
      p.qty += accepted;
      o.received += accepted;
      if (o.received === o.qty) p.order = null;
      break;
    }
    default:
      throw new Invalid("Unsupported action.");
  }
  units(p.qty, true);
  p.emptySince = p.qty === 0 ? p.emptySince ?? now : null;
  p.version++;
  return { part: p, kind, note, delta: p.qty - (old?.qty || 0) };
}
function samples() {
  const a = [
    ["BRG-6205", "Deep groove bearing", "A-01", 4, 5, 18, true],
    ["BLT-A42", "V-belt A42", "B-03", 12, 4, 20, true],
    ["FLT-10", "Hydraulic oil filter", "C-02", 0, 3, 10, true],
    ["RLY-24", "Control relay 24V", "D-04", 8, 3, 12, true],
    ["SEAL-32", "Rotary shaft seal", "A-05", 2, 3, 14, false],
    ["FUS-16", "Ceramic fuse 16A", "D-01", 28, 8, 40, false],
    ["BLT-M8", "Hex bolt M8 \xD7 30", "B-02", 72, 20, 100, false],
    ["SNS-12", "Proximity sensor", "D-02", 6, 2, 10, true],
    ["OR-40", "O-ring 40 mm", "A-06", 15, 5, 25, false],
    ["GSK-50", "Flange gasket", "C-04", 3, 4, 12, false],
    ["CLP-20", "Hose clamp", "C-08", 23, 6, 30, false],
    ["BRG-6302", "Ball bearing 6302", "A-02", 7, 3, 14, true]
  ];
  return a.map(([sku, name, bin, qty, min, target, critical]) => ({ sku, name, bin, qty, min, target, critical, order: null, version: 0, emptySince: null, checked: null, variance: null }));
}
export {
  Invalid,
  apply,
  check,
  clean,
  code,
  day,
  overdue,
  samples,
  state,
  suggest,
  waiting
};
