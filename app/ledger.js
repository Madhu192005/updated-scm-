import { apply, check, clean, code, samples } from "./model.js";
async function hash(s) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
class Conflict extends Error {
}
class Denied extends Error {
}
const latest = "SELECT * FROM entries WHERE room=? AND entity=? ORDER BY version DESC LIMIT 1";
async function access(db, user, scope) {
  const own = (await hash("store:" + user.userId)).slice(0, 32);
  const demo = scope === "demo";
  const room = demo ? "sample-" + own : scope === "mine" ? own : scope;
  const email = user.email.toLowerCase();
  const who = { ...user, email };
  if (demo || room === own) return { room, demo, role: "owner", user: who };
  check(/^[0-9a-f]{32}$/.test(room), "Invalid store link.");
  const row = await db.prepare(latest).bind(room, "@" + email).first();
  if (row && ["manager", "staff"].includes(row.kind)) return { room, demo, role: row.kind, user: who };
  throw new Denied("Ask the owner to grant your signed-in email access to this store.");
}
async function read(db, a, limit) {
  const { room, demo, role, user } = a;
  const rows = await db.prepare("SELECT * FROM entries WHERE id IN (SELECT MAX(id) FROM entries WHERE room=? GROUP BY entity) ORDER BY id").bind(room).all();
  const parts = new Map((demo ? samples() : []).map((p) => [p.sku, p]));
  const members = [];
  for (const r of rows.results) {
    if (r.entity.startsWith("@")) {
      if (role === "owner") members.push({ email: r.entity.slice(1), version: r.version, role: r.kind });
    } else if (r.kind === "Delete") parts.delete(r.entity);
    else parts.set(r.entity, JSON.parse(r.snapshot));
  }
  const history = await db.prepare("SELECT id,entity,kind,note,who,time,delta,snapshot FROM entries WHERE room=? AND entity NOT LIKE '@%' ORDER BY id DESC LIMIT ?").bind(room, limit + 1).all();
  const events = history.results.slice(0, limit).map(({ id, entity, who, time, kind, note, delta, snapshot }) => ({ id, entity, who, time, kind, note, delta, part: JSON.parse(snapshot) }));
  return { room, demo, role, user: user.email, items: Array.from(parts.values()), events, members, more: history.results.length > limit };
}
async function write(db, a, b) {
  const { room, role, user, demo } = a, now = Date.now();
  const op = clean(b.op, "operation ID", 80);
  check(/^[a-z0-9-]{20,80}$/i.test(op), "Invalid operation ID.");
  const fp = await hash(JSON.stringify([user.userId, b]));
  async function duplicate() {
    const prior = await db.prepare("SELECT fingerprint FROM entries WHERE room=? AND op=?").bind(room, op).first();
    if (prior && prior.fingerprint !== fp) throw new Conflict("This operation ID was already used. Review the latest stock.");
    return !!prior;
  }
  if (await duplicate()) return;
  const member = b.kind === "Member";
  let entity = "", kind = "", note = "", snapshot = "", delta = 0;
  if (member) {
    if (role !== "owner" || demo) throw new Denied("Only the live store owner can grant access.");
    const email = clean(b.email, "email", 150).toLowerCase();
    check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email !== user.email, "Use a different valid account email.");
    entity = "@" + email;
    kind = String(b.role);
    check(["manager", "staff", "removed"].includes(kind), "Invalid role.");
    snapshot = "{}";
  } else entity = code(b.sku);
  const row = await db.prepare(latest).bind(room, entity).first();
  const ver = row?.version || 0;
  const deleted = row?.kind === "Delete";
  // Reuse the SKU with a fresh opening balance, keeping ledger versions monotonic.
  const readd = deleted && b.kind === "Add" && b.version === 0;
  if (!readd && (deleted || b.version !== ver)) {
    if (await duplicate()) return;
    throw new Conflict("This record changed. Review the refreshed balance and try again.");
  }
  if (!member) {
    const old = readd ? undefined : row ? JSON.parse(row.snapshot) : demo ? samples().find((p) => p.sku === entity) : void 0;
    const result = apply(old, b, role, now);
    result.part.version = ver + 1;
    kind = result.kind;
    note = result.note;
    snapshot = JSON.stringify(result.part);
    delta = result.delta;
  }
  const sql = "INSERT INTO entries(room,entity,version,op,fingerprint,who,time,kind,note,delta,snapshot) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ?=1 OR (SELECT kind FROM entries WHERE room=? AND entity=? ORDER BY version DESC LIMIT 1)=?";
  try {
    const ret = await db.prepare(sql).bind(room, entity, ver + 1, op, fp, user.email, now, kind, note, delta, snapshot, role === "owner" ? 1 : 0, room, "@" + user.email, role).run();
    if (!ret.meta.changes) throw new Denied("Access changed. Refresh the page.");
  } catch (e) {
    if (await duplicate()) return;
    if (/unique constraint/i.test(String(e))) throw new Conflict("Another user updated this part. Check the refreshed balance.");
    throw e;
  }
}
export {
  Conflict,
  Denied,
  access,
  read,
  write
};
