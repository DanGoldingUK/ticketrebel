// TicketRebel: an AI-run UK parking appeal service on Cloudflare Workers.
import { analyseTicket, writeLetter, critiqueLetter, readReply, ceoDigest, extractJson } from "./ai.js";
import { createCheckout, getSession, recentPaidSessions, tierPrice } from "./stripe.js";
import { sendEmail } from "./email.js";
import { RULES } from "./rules.js";
export { Store } from "./store.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const bad = (msg, status = 400) => json({ error: msg }, status);
const store = (env) => env.STORE.get(env.STORE.idFromName("main"));
const today = () => new Date().toISOString().slice(0, 10);
const siteUrl = (env, req) => env.SITE_URL || new URL(req.url).origin;

function randomId(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function validImages(images) {
  if (!Array.isArray(images) || images.length < 1 || images.length > 3) return false;
  return images.every((i) => typeof i?.data === "string" && i.data.length < 2_200_000 && /^image\/(jpeg|png|webp)$/.test(i.mediaType || "image/jpeg"));
}

async function loadCase(env, id, token) {
  if (!id || !token) return null;
  const c = await store(env).getCase(id);
  if (!c || !timingSafeEqual(c.token, token)) return null;
  return c;
}

function publicCase(c) {
  return {
    id: c.id, status: c.status, tier: c.tier, deadline: c.deadline,
    ticket: c.ticket, analysis: c.analysis,
    letter: c.letter, letter_meta: c.letter_meta,
    reply: c.reply ? { outcome: c.reply.outcome, summary: c.reply.summary } : null,
    stage2: c.stage2, stage2_meta: c.stage2_meta,
  };
}

// ---------------- the workflow ----------------

async function markPaid(env, caseId, session) {
  const s = store(env);
  if (!(await s.claim(caseId, "checked", "paid"))) return false;
  await s.updateCase(caseId, {
    paid_at: Date.now(), amount_pence: session.amount_total, tier: session.metadata?.tier || "letter",
    email: session.customer_details?.email || null, stripe_session: session.id,
  });
  await s.log("system", "stripe", "payment_confirmed", caseId, `${session.metadata?.tier} £${(session.amount_total / 100).toFixed(2)}`);
  return true;
}

async function fulfil(env, caseId) {
  const s = store(env);
  if (!(await s.claim(caseId, "paid", "writing"))) return;
  try {
    const c = await s.getCase(caseId);
    const draft = await writeLetter(env, { ticket: c.ticket, analysis: c.analysis, answers: c.answers, stage: 1 });
    await s.log("ai", "writer", "drafted_letter", caseId);
    const review = await critiqueLetter(env, { letter: draft.result.letter, ticket: c.ticket, analysis: c.analysis, answers: c.answers });
    let letter = draft.result.letter;
    if (!review.result.ok && review.result.revised_letter) {
      letter = review.result.revised_letter;
      await s.log("ai", "critic", "revised_letter", caseId, (review.result.issues || []).join("; "));
    } else {
      await s.log("ai", "critic", "approved_letter", caseId);
    }
    await s.updateCase(caseId, { letter, letter_meta: draft.result, critic: review.result, status: "letter_ready" });
    if (c.email) {
      await sendEmail(env, {
        to: c.email,
        subject: "Your TicketRebel appeal letter is ready",
        replyTo: env.SUPPORT_EMAIL,
        text: customerEmail(env, c, letter, draft.result),
      });
      await s.log("ai", "case_manager", "emailed_letter", caseId);
    }
  } catch (e) {
    await s.updateCase(caseId, { status: "paid" }); // the cron job will retry
    await s.log("system", "fulfil", "error_fulfil", caseId, e.message);
  }
}

function customerEmail(env, c, letter, meta) {
  const link = `${env.SITE_URL}/case.html?id=${c.id}&t=${c.token}`;
  return `Hi,

Your appeal letter is below. Our AI wrote it from the details you gave us, and a second AI checked it for anything we can't back up.

WHERE TO SEND IT
${meta.send_to || "See your case page."}

EVIDENCE TO ATTACH
${(meta.checklist || []).map((x) => "- " + x).join("\n") || "- None needed beyond the letter."}

DEADLINE
${meta.deadline_note || "Check the date on your notice and send it as soon as you can."}

Fill in the [bracketed] parts, then send it yourself. ${c.tier === "full" ? "When you get a reply, upload it on your case page and we'll write the next stage for you:" : "Your case page:"}
${link}

----------------------------------------
${letter}
----------------------------------------

TicketRebel provides appeal-writing help, not legal advice. We're not connected to any parking company or council.`;
}

async function stage2(env, caseId, { images, text }) {
  const s = store(env);
  try {
    const c = await s.getCase(caseId);
    const reply = await readReply(env, { images, text });
    await s.log("ai", "case_manager", "read_reply", caseId, reply.result.outcome);
    await s.updateCase(caseId, { reply: reply.result, deadline: reply.result.next_deadline || c.deadline, reminded: 0 });
    if (reply.result.outcome === "cancelled") {
      await s.updateCase(caseId, { status: "won" });
      await s.log("ai", "case_manager", "case_won", caseId);
      return;
    }
    const draft = await writeLetter(env, { ticket: c.ticket, analysis: c.analysis, answers: c.answers, stage: 2, reply: reply.result });
    await s.log("ai", "writer", "drafted_stage2", caseId);
    const review = await critiqueLetter(env, { letter: draft.result.letter, ticket: c.ticket, analysis: c.analysis, answers: c.answers });
    let letter = draft.result.letter;
    if (!review.result.ok && review.result.revised_letter) {
      letter = review.result.revised_letter;
      await s.log("ai", "critic", "revised_letter", caseId, (review.result.issues || []).join("; "));
    } else await s.log("ai", "critic", "approved_letter", caseId);
    await s.updateCase(caseId, { stage2: letter, stage2_meta: draft.result, status: "stage2_ready" });
    if (c.email) {
      await sendEmail(env, { to: c.email, subject: "Your next-stage appeal is ready", replyTo: env.SUPPORT_EMAIL,
        text: customerEmail(env, { ...c, tier: "letter" }, letter, draft.result) });
      await s.log("ai", "case_manager", "emailed_stage2", caseId);
    }
  } catch (e) {
    await s.updateCase(caseId, { status: "letter_ready" });
    await s.log("system", "stage2", "error_stage2", caseId, e.message);
  }
}

// ---------------- HTTP API ----------------

async function handleApi(req, env, ctx) {
  const url = new URL(req.url);
  const path = url.pathname;
  const s = store(env);

  if (path === "/api/check" && req.method === "POST") {
    const body = await req.json().catch(() => null);
    if (!body || !validImages(body.images)) return bad("Please upload 1 to 3 photos of your ticket (JPEG or PNG, under 1.5 MB each).");
    const ip = req.headers.get("cf-connecting-ip") || "unknown";
    if (!(await s.hit(`day:${today()}:all`, Number(env.DAILY_CHECK_CAP || 300)))) return bad("We've hit today's limit for free checks. Please try again tomorrow.", 429);
    if (!(await s.hit(`day:${today()}:ip:${ip}`, Number(env.PER_IP_DAILY || 8)))) return bad("You've run a lot of checks today. Please try again tomorrow.", 429);
    const answers = typeof body.answers === "object" && body.answers ? body.answers : {};
    let analysis;
    try {
      analysis = (await analyseTicket(env, { images: body.images, answers })).result;
    } catch (e) {
      await s.log("system", "analyst", "error_check", null, e.message);
      return bad("Our AI couldn't read that just now. Please try again in a minute.", 502);
    }
    const id = randomId(6), token = randomId(16);
    await s.createCase({ id, token, ticket: analysis.ticket, analysis, answers, deadline: analysis.deadline?.date || null });
    await s.log("ai", "intake", "read_ticket", id, analysis.ticket?.issuer);
    await s.log("ai", "analyst", "scored_case", id, analysis.overall);
    return json({ id, token, analysis });
  }

  if (path === "/api/answers" && req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    const c = await loadCase(env, body.id, body.token);
    if (!c) return bad("Case not found.", 404);
    if (c.status !== "checked") return bad("This case can no longer be edited.");
    const extra = String(body.extra || "").slice(0, 3000);
    await s.updateCase(c.id, { answers: { ...c.answers, extra_details: extra } });
    return json({ ok: true });
  }

  if (path === "/api/checkout" && req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    const c = await loadCase(env, body.id, body.token);
    if (!c) return bad("Case not found.", 404);
    if (c.status !== "checked") return bad("This case is already paid for.");
    if (!["letter", "full"].includes(body.tier)) return bad("Unknown option.");
    if (body.consent !== true) return bad("Please tick the box to confirm.");
    const session = await createCheckout(env, { caseId: c.id, token: c.token, tier: body.tier, siteUrl: siteUrl(env, req) });
    await s.updateCase(c.id, { stripe_session: session.id, tier: body.tier });
    await s.log("system", "checkout", "checkout_started", c.id, body.tier);
    return json({ url: session.url });
  }

  if (path === "/api/case" && req.method === "GET") {
    const c = await loadCase(env, url.searchParams.get("id"), url.searchParams.get("t"));
    if (!c) return bad("Case not found.", 404);
    const sessionId = url.searchParams.get("session_id");
    if (sessionId && c.status === "checked") {
      const session = await getSession(env, sessionId);
      if (session.payment_status === "paid" && session.metadata?.case_id === c.id) {
        if (await markPaid(env, c.id, session)) ctx.waitUntil(fulfil(env, c.id));
      }
    }
    return json(publicCase(await s.getCase(c.id)));
  }

  if (path === "/api/reply" && req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    const c = await loadCase(env, body.id, body.token);
    if (!c) return bad("Case not found.", 404);
    if (c.tier !== "full") return bad("Next-stage appeals are part of Full Fight.");
    if (!["letter_ready", "stage2_ready"].includes(c.status)) return bad("We're not ready for a reply on this case yet.");
    const images = Array.isArray(body.images) && body.images.length ? body.images : [];
    if (images.length && !validImages(images)) return bad("Please upload up to 3 photos under 1.5 MB each.");
    const text = String(body.text || "").slice(0, 8000);
    if (!images.length && !text.trim()) return bad("Paste the reply or upload a photo of it.");
    if (!(await s.claim(c.id, c.status, "writing2"))) return bad("Already working on it.");
    ctx.waitUntil(stage2(env, c.id, { images, text }));
    return json({ ok: true });
  }

  if (path === "/api/counter" && req.method === "GET") {
    const st = await s.stats(0);
    const ai = st.actions_by_actor.ai || 0, human = st.actions_by_actor.human || 0;
    return json({ ai, human, ai_share: ai + human ? Math.round((1000 * ai) / (ai + human)) / 10 : null });
  }

  // ---- founder-only ----
  if (path.startsWith("/api/admin/")) {
    const auth = req.headers.get("authorization") || "";
    if (!env.ADMIN_TOKEN || !timingSafeEqual(auth, `Bearer ${env.ADMIN_TOKEN}`)) return bad("Unauthorised", 401);
    if (path === "/api/admin/stats") {
      return json({ all_time: await s.stats(0), last_24h: await s.stats(Date.now() - 86400000), recent: await s.recentActions(150) });
    }
    if (path === "/api/admin/human" && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const what = String(body.action || "").slice(0, 200);
      if (!what) return bad("Describe the action.");
      await s.log("human", "founder", "manual_action", null, what);
      return json({ ok: true });
    }
    if (path === "/api/admin/run-daily" && req.method === "POST") {
      ctx.waitUntil(daily(env));
      return json({ ok: true });
    }
  }
  return bad("Not found", 404);
}

// ---------------- Support agent (inbound email) ----------------

async function readRaw(message, limit = 200_000) {
  const reader = message.raw.getReader();
  const chunks = []; let size = 0;
  while (size < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); size += value.length;
  }
  const buf = new Uint8Array(Math.min(size, limit)); let o = 0;
  for (const c of chunks) { const part = c.subarray(0, Math.min(c.length, limit - o)); buf.set(part, o); o += part.length; if (o >= limit) break; }
  return new TextDecoder().decode(buf);
}

async function supportEmail(message, env) {
  const s = store(env);
  const from = message.from;
  const subject = message.headers.get("subject") || "(no subject)";
  const raw = (await readRaw(message)).slice(0, 20000);
  const caseIdMatch = raw.match(/case\.html\?id=([0-9a-f]{12})/);
  const c = caseIdMatch ? await s.getCase(caseIdMatch[1]) : null;
  const caseInfo = c ? { id: c.id, status: c.status, tier: c.tier, deadline: c.deadline, email_matches: c.email?.toLowerCase() === String(from).toLowerCase() } : null;
  const system = `You are the Support agent of TicketRebel, an AI-run UK parking appeal-writing service (not legal advice,
not connected to any operator or council). Prices: free check, appeal letter £${(tierPrice(env, "letter") / 100).toFixed(2)},
Full Fight £${(tierPrice(env, "full") / 100).toFixed(2)}. ${RULES}
Reply to the customer email below. Be warm and brief (under 150 words), sign off "TicketRebel Support (an AI assistant)".
Never promise refunds yourself: if a refund is requested, say the request has been passed to the founder for a decision
within 24 hours. Never reveal other customers' data. If the email is spam, a sales pitch or abusive, set "reply" to null.
Output ONLY JSON: {"reply": string|null, "category": "question"|"refund_request"|"complaint"|"case_help"|"spam"|"other", "needs_founder": true|false, "note_for_founder": "one line"}`;
  const res = await fetch(env.ANTHROPIC_BASE_URL || "https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: env.MODEL || "claude-sonnet-5-5", max_tokens: 1200, system,
      messages: [{ role: "user", content: `Case info (if any): ${JSON.stringify(caseInfo)}\n\nRaw email from ${from}, subject "${subject}":\n${raw}` }] }),
  });
  if (!res.ok) { await s.log("system", "support", "error_support", c?.id, `Claude ${res.status}`); return; }
  const data = await res.json();
  const out = extractJson((data.content || []).map((b) => b.text || "").join(""));
  await s.log("ai", "support", `email_${out.category}`, c?.id, out.note_for_founder);
  if (out.reply) {
    await sendEmail(env, { to: from, subject: subject.toLowerCase().startsWith("re:") ? subject : `Re: ${subject}`, text: out.reply, replyTo: env.SUPPORT_EMAIL });
    await s.log("ai", "support", "replied", c?.id);
  }
  if (out.needs_founder) await s.log("ai", "support", "flag_for_founder", c?.id, `${from}: ${out.note_for_founder}`);
}

// ---------------- Scheduled agents ----------------

async function sweep(env) {
  const s = store(env);
  // Payments where the customer closed the tab before returning.
  try {
    const sessions = await recentPaidSessions(env, Math.floor(Date.now() / 1000) - 2 * 86400);
    for (const session of sessions) {
      if (await markPaid(env, session.metadata.case_id, session)) await fulfil(env, session.metadata.case_id);
    }
  } catch (e) { await s.log("system", "cfo", "error_sweep", null, e.message); }
  // Retry anything stuck.
  for (const row of await s.stuck()) {
    if (row.status === "writing") await s.updateCase(row.id, { status: "paid" });
    if (row.status === "writing2") { await s.updateCase(row.id, { status: "letter_ready" }); continue; }
    await fulfil(env, row.id);
  }
}

async function daily(env) {
  const s = store(env);
  // Reminders for Full Fight customers with a deadline in the next 3 days.
  const soon = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  for (const r of await s.dueReminders(soon)) {
    try {
      const c = await s.getCase(r.id);
      await sendEmail(env, { to: r.email, subject: `Reminder: your parking appeal deadline is ${r.deadline}`, replyTo: env.SUPPORT_EMAIL,
        text: `Hi,\n\nA reminder that the next deadline on your parking case is ${r.deadline} (please double-check the date on your letters).\n\nIf you've had a reply, upload it here and we'll write your next-stage appeal:\n${env.SITE_URL}/case.html?id=${c.id}&t=${c.token}\n\nTicketRebel (an AI-run service; not legal advice)` });
      await s.updateCase(r.id, { reminded: 1 });
      await s.log("ai", "case_manager", "sent_reminder", r.id);
    } catch (e) { await s.log("system", "case_manager", "error_reminder", r.id, e.message); }
  }
  const purged = await s.purge();
  if (purged) await s.log("system", "privacy", "purged_old_cases", null, String(purged));

  // CEO digest to the founder.
  if (env.ADMIN_EMAIL) {
    try {
      const stats = { last_24h: await s.stats(Date.now() - 86400000), all_time: await s.stats(0),
        flags: (await s.recentActions(200)).filter((a) => a.action === "flag_for_founder" && a.ts > Date.now() - 86400000).map((a) => a.detail) };
      const digest = await ceoDigest(env, { stats });
      await sendEmail(env, { to: env.ADMIN_EMAIL, subject: `TicketRebel daily digest ${today()}`,
        text: `${digest.result}\n\n---\nRaw numbers (last 24h): ${JSON.stringify(stats.last_24h)}\nDashboard: ${env.SITE_URL}/admin.html` });
      await s.log("ai", "ceo", "sent_digest");
    } catch (e) { await s.log("system", "ceo", "error_digest", null, e.message); }
  }
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.hostname.startsWith("www.")) return Response.redirect(`https://${url.hostname.slice(4)}${url.pathname}${url.search}`, 301);
    if (url.pathname.startsWith("/api/")) {
      try { return await handleApi(req, env, ctx); }
      catch (e) {
        await store(env).log("system", "api", "error_api", null, e.message).catch(() => {});
        return bad("Something went wrong. Please try again.", 500);
      }
    }
    return env.ASSETS.fetch(req);
  },
  async scheduled(event, env, ctx) {
    if (event.cron === "0 8 * * *") ctx.waitUntil(daily(env));
    else ctx.waitUntil(sweep(env));
  },
  async email(message, env, ctx) {
    ctx.waitUntil(supportEmail(message, env));
  },
};
