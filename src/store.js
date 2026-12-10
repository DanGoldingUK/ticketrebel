// One Durable Object with SQLite holds all cases and the action log.
// No database to provision: Cloudflare creates it on first deploy.
import { DurableObject } from "cloudflare:workers";
import { fulfil, writeStage2 } from "./workflow.js";

const RETENTION_DAYS = 90;

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS cases (
        id TEXT PRIMARY KEY, token TEXT NOT NULL, created INTEGER NOT NULL,
        status TEXT NOT NULL, tier TEXT, email TEXT,
        ticket TEXT, analysis TEXT, answers TEXT,
        letter TEXT, letter_meta TEXT, critic TEXT,
        reply TEXT, stage2 TEXT, stage2_meta TEXT,
        stripe_session TEXT, paid_at INTEGER, amount_pence INTEGER,
        deadline TEXT, reminded INTEGER DEFAULT 0, updated INTEGER
      );
      CREATE TABLE IF NOT EXISTS actions (
        id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL,
        actor TEXT NOT NULL, agent TEXT NOT NULL, action TEXT NOT NULL,
        case_id TEXT, detail TEXT
      );
      CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS content (id INTEGER PRIMARY KEY AUTOINCREMENT, created INTEGER NOT NULL,
        kind TEXT NOT NULL, title TEXT, body TEXT, status TEXT NOT NULL DEFAULT 'draft');
      CREATE TABLE IF NOT EXISTS jobs (kind TEXT NOT NULL, case_id TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
        run_after INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (kind, case_id));
    `);
    try { this.sql.exec("ALTER TABLE content ADD COLUMN note TEXT"); } catch { /* already there */ }
  }

  // ---- rate limits (protects API spend) ----
  hit(key, max) {
    const row = this.sql.exec("SELECT count FROM limits WHERE key = ?", key).toArray()[0];
    const count = row ? row.count : 0;
    if (count >= max) return false;
    this.sql.exec("INSERT INTO limits (key, count) VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET count = count + 1", key);
    return true;
  }

  // ---- background jobs (run by the alarm, up to 15 minutes each) ----
  async enqueue(kind, caseId) {
    this.sql.exec("INSERT OR IGNORE INTO jobs (kind, case_id) VALUES (?, ?)", kind, caseId);
    const existing = await this.ctx.storage.getAlarm();
    if (existing === null || existing > Date.now() + 1000) await this.ctx.storage.setAlarm(Date.now() + 200);
  }

  async alarm() {
    const MAX_ATTEMPTS = 3;
    const jobs = this.sql.exec("SELECT kind, case_id, attempts FROM jobs WHERE run_after <= ? ORDER BY rowid LIMIT 10", Date.now()).toArray();
    for (const job of jobs) {
      try {
        if (job.kind === "fulfil") await fulfil(this.env, this, job.case_id);
        else if (job.kind === "stage2") await writeStage2(this.env, this, job.case_id);
        this.sql.exec("DELETE FROM jobs WHERE kind = ? AND case_id = ?", job.kind, job.case_id);
      } catch (e) {
        const attempts = job.attempts + 1;
        if (attempts >= MAX_ATTEMPTS) {
          this.sql.exec("DELETE FROM jobs WHERE kind = ? AND case_id = ?", job.kind, job.case_id);
          this.updateCase(job.case_id, { status: job.kind === "fulfil" ? "failed" : "letter_ready" });
          this.log("system", "jobs", "flag_for_founder", job.case_id, `${job.kind} failed ${attempts} times: ${e.message}. Customer may need a refund.`);
        } else {
          this.sql.exec("UPDATE jobs SET attempts = ?, run_after = ? WHERE kind = ? AND case_id = ?", attempts, Date.now() + attempts * 60000, job.kind, job.case_id);
        }
      }
    }
    const next = this.sql.exec("SELECT MIN(run_after) AS t FROM jobs").toArray()[0]?.t;
    if (next !== null && next !== undefined) await this.ctx.storage.setAlarm(Math.max(next, Date.now() + 200));
  }

  // ---- action log ----
  log(actor, agent, action, caseId = null, detail = null) {
    this.sql.exec(
      "INSERT INTO actions (ts, actor, agent, action, case_id, detail) VALUES (?, ?, ?, ?, ?, ?)",
      Date.now(), actor, agent, action, caseId, detail ? String(detail).slice(0, 500) : null
    );
  }

  // ---- cases ----
  createCase(c) {
    const now = Date.now();
    this.sql.exec(
      "INSERT INTO cases (id, token, created, status, ticket, analysis, answers, deadline, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      c.id, c.token, now, "checked", JSON.stringify(c.ticket), JSON.stringify(c.analysis), JSON.stringify(c.answers), c.deadline || null, now
    );
  }

  getCase(id) {
    const row = this.sql.exec("SELECT * FROM cases WHERE id = ?", id).toArray()[0];
    if (!row) return null;
    for (const k of ["ticket", "analysis", "answers", "letter_meta", "critic", "reply", "stage2_meta"]) {
      if (row[k]) { try { row[k] = JSON.parse(row[k]); } catch { /* keep text */ } }
    }
    return row;
  }

  updateCase(id, fields) {
    const keys = Object.keys(fields);
    if (!keys.length) return;
    const allowed = new Set(["status", "tier", "email", "letter", "letter_meta", "critic", "reply", "stage2", "stage2_meta",
      "stripe_session", "paid_at", "amount_pence", "deadline", "reminded", "answers"]);
    const sets = [], vals = [];
    for (const k of keys) {
      if (!allowed.has(k)) throw new Error(`bad field ${k}`);
      let v = fields[k];
      if (v !== null && typeof v === "object") v = JSON.stringify(v);
      sets.push(`${k} = ?`); vals.push(v);
    }
    sets.push("updated = ?"); vals.push(Date.now());
    this.sql.exec(`UPDATE cases SET ${sets.join(", ")} WHERE id = ?`, ...vals, id);
  }

  // Atomically claim a case for letter generation so it is only done once.
  claim(id, fromStatus, toStatus) {
    const row = this.sql.exec("SELECT status FROM cases WHERE id = ?", id).toArray()[0];
    if (!row || row.status !== fromStatus) return false;
    this.sql.exec("UPDATE cases SET status = ?, updated = ? WHERE id = ?", toStatus, Date.now(), id);
    return true;
  }

  findBySession(sessionId) {
    return this.sql.exec("SELECT id FROM cases WHERE stripe_session = ?", sessionId).toArray()[0]?.id || null;
  }

  dueReminders(untilDate) {
    return this.sql.exec(
      "SELECT id, email, deadline FROM cases WHERE tier = 'full' AND reminded = 0 AND deadline IS NOT NULL AND deadline <= ? AND email IS NOT NULL AND status IN ('letter_ready','stage2_ready')",
      untilDate
    ).toArray();
  }

  stuck() {
    // paid cases whose letter generation crashed (stuck for 15+ minutes)
    // 'paid' = payment confirmed but no letter yet (e.g. after a failed attempt): retry straight away.
    // 'writing'/'writing2' = generation started: only treat as stuck after 5 minutes (a job normally takes 1 to 2).
    return this.sql.exec("SELECT id, status FROM cases WHERE status = 'paid' OR (status IN ('writing','writing2') AND updated < ?)", Date.now() - 5 * 60 * 1000).toArray();
  }

  purge() {
    const cutoff = Date.now() - RETENTION_DAYS * 86400000;
    const n = this.sql.exec("SELECT COUNT(*) AS n FROM cases WHERE created < ?", cutoff).toArray()[0].n;
    this.sql.exec("DELETE FROM cases WHERE created < ?", cutoff);
    this.sql.exec("DELETE FROM limits WHERE key LIKE 'day:%' AND key NOT LIKE ?", `%${new Date().toISOString().slice(0, 10)}%`);
    return n;
  }

  stats(sinceMs) {
    const one = (q, ...a) => this.sql.exec(q, ...a).toArray()[0];
    const since = sinceMs ?? 0;
    const actors = this.sql.exec("SELECT actor, COUNT(*) AS n FROM actions WHERE ts >= ? GROUP BY actor", since).toArray();
    const agents = this.sql.exec("SELECT agent, COUNT(*) AS n FROM actions WHERE ts >= ? GROUP BY agent ORDER BY n DESC", since).toArray();
    return {
      checks: one("SELECT COUNT(*) AS n FROM cases WHERE created >= ?", since).n,
      paid: one("SELECT COUNT(*) AS n FROM cases WHERE paid_at >= ?", since).n,
      revenue_pence: one("SELECT COALESCE(SUM(amount_pence),0) AS n FROM cases WHERE paid_at >= ?", since).n,
      paid_letter: one("SELECT COUNT(*) AS n FROM cases WHERE paid_at >= ? AND tier = 'letter'", since).n,
      paid_full: one("SELECT COUNT(*) AS n FROM cases WHERE paid_at >= ? AND tier = 'full'", since).n,
      critic_fixes: one("SELECT COUNT(*) AS n FROM actions WHERE ts >= ? AND agent = 'critic' AND action = 'revised_letter'", since).n,
      errors: one("SELECT COUNT(*) AS n FROM actions WHERE ts >= ? AND action LIKE 'error%'", since).n,
      actions_by_actor: Object.fromEntries(actors.map((r) => [r.actor, r.n])),
      actions_by_agent: Object.fromEntries(agents.map((r) => [r.agent, r.n])),
    };
  }

  saveContent(kind, title, body) {
    this.sql.exec("INSERT INTO content (created, kind, title, body) VALUES (?, ?, ?, ?)", Date.now(), kind, title, JSON.stringify(body));
  }

  getContent(id) {
    const r = this.sql.exec("SELECT id, created, kind, title, body, status, note FROM content WHERE id = ?", id).toArray()[0];
    return r ? { ...r, body: JSON.parse(r.body) } : null;
  }

  setContentStatus(id, status, note = null) {
    this.sql.exec("UPDATE content SET status = ?, note = ? WHERE id = ?", status, note, id);
  }

  // Scripts waiting for the video pipeline: drafted in the last 20 hours and not yet rendered.
  videoQueue() {
    // Failed ones are retried (manual re-runs). Scripts without a scene plan (older format) are skipped.
    const rows = this.sql.exec("SELECT id, created, kind, title, body, status FROM content WHERE kind = 'video_script' AND status IN ('draft','failed') AND created > ? ORDER BY id", Date.now() - 20 * 3600000).toArray()
      .map((r) => ({ ...r, body: JSON.parse(r.body) }));
    for (const r of rows) if (!Array.isArray(r.body.scenes) || !r.body.scenes.length) this.setContentStatus(r.id, "skipped", "older script format (no scene plan)");
    return rows.filter((r) => Array.isArray(r.body.scenes) && r.body.scenes.length);
  }

  listContent(limit = 20) {
    return this.sql.exec("SELECT id, created, kind, title, body, status, note FROM content ORDER BY id DESC LIMIT ?", limit).toArray()
      .map((r) => ({ ...r, body: JSON.parse(r.body) }));
  }

  recentErrors(sinceMs, limit = 15) {
    return this.sql.exec("SELECT ts, agent, action, case_id, detail FROM actions WHERE ts >= ? AND action LIKE 'error%' ORDER BY id DESC LIMIT ?", sinceMs, limit).toArray()
      .map((r) => ({ at: new Date(r.ts).toISOString().slice(0, 16).replace("T", " "), agent: r.agent, action: r.action, case: r.case_id, detail: (r.detail || "").slice(0, 160) }));
  }

  contentSince(sinceMs) {
    return this.sql.exec("SELECT id, created, title, status, note FROM content WHERE kind = 'video_script' AND created >= ? ORDER BY id", sinceMs).toArray()
      .map((r) => ({ id: r.id, drafted: new Date(r.created).toISOString().slice(0, 16).replace("T", " "), title: r.title, status: r.status, note: r.note }));
  }

  recentActions(limit = 100) {
    return this.sql.exec("SELECT ts, actor, agent, action, case_id, detail FROM actions ORDER BY id DESC LIMIT ?", limit).toArray();
  }
}
