// Long-running agent jobs. These run inside the Durable Object's alarm handler (up to 15 minutes),
// never in a request's waitUntil (which is cut off about 30 seconds after the response).
// `s` is the Store itself, so its methods are called directly.
import { writeLetter, critiqueLetter } from "./ai.js";
import { sendEmail } from "./email.js";

export function customerEmail(env, c, letter, meta, nextStage) {
  const link = `${env.SITE_URL}/case.html?id=${c.id}&t=${c.token}`;
  return `Hi,

Your appeal letter is below. Our AI wrote it from the details you gave us, and a second AI checked it for anything we can't back up.

WHERE TO SEND IT
${meta.send_to || "See your case page."}

EVIDENCE TO ATTACH
${(meta.checklist || []).map((x) => "- " + x).join("\n") || "- None needed beyond the letter."}

DEADLINE
${meta.deadline_note || "Check the date on your notice and send it as soon as you can."}

Fill in the [bracketed] parts, then send it yourself. ${nextStage ? "When you get a reply, upload it on your case page and we'll write the next stage for you:" : "Your case page:"}
${link}

----------------------------------------
${letter}
----------------------------------------

TicketRebel provides appeal-writing help, not legal advice. We're not connected to any parking company or council.`;
}

async function writeAndCheck(env, s, c, stage) {
  const draft = await writeLetter(env, { ticket: c.ticket, analysis: c.analysis, answers: c.answers, stage, reply: stage === 2 ? c.reply : null });
  await s.log("ai", "writer", stage === 1 ? "drafted_letter" : "drafted_stage2", c.id);
  const review = await critiqueLetter(env, { letter: draft.result.letter, ticket: c.ticket, analysis: c.analysis, answers: c.answers });
  let letter = draft.result.letter;
  if (!review.result.ok && review.result.revised_letter) {
    letter = review.result.revised_letter;
    await s.log("ai", "critic", "revised_letter", c.id, (review.result.issues || []).join("; "));
  } else {
    await s.log("ai", "critic", "approved_letter", c.id);
  }
  return { letter, meta: draft.result, review: review.result };
}

// Stage one. Throws on failure so the job runner can count attempts.
export async function fulfil(env, s, caseId) {
  if (!(await s.claim(caseId, "paid", "writing"))) return;
  try {
    const c = await s.getCase(caseId);
    const { letter, meta, review } = await writeAndCheck(env, s, c, 1);
    await s.updateCase(caseId, { letter, letter_meta: meta, critic: review, status: "letter_ready" });
    if (c.email) {
      try {
        await sendEmail(env, { to: c.email, subject: "Your TicketRebel appeal letter is ready", replyTo: env.SUPPORT_EMAIL,
          text: customerEmail(env, c, letter, meta, c.tier === "full") });
        await s.log("ai", "case_manager", "emailed_letter", caseId);
      } catch (e) { await s.log("system", "email", "error_email", caseId, e.message); }
    }
  } catch (e) {
    await s.updateCase(caseId, { status: "paid" });
    await s.log("system", "fulfil", "error_fulfil", caseId, e.message);
    throw e;
  }
}

// Stage two (the reply has already been read and saved on the case).
export async function writeStage2(env, s, caseId) {
  try {
    const c = await s.getCase(caseId);
    const { letter, meta } = await writeAndCheck(env, s, c, 2);
    await s.updateCase(caseId, { stage2: letter, stage2_meta: meta, status: "stage2_ready" });
    if (c.email) {
      try {
        await sendEmail(env, { to: c.email, subject: "Your next-stage appeal is ready", replyTo: env.SUPPORT_EMAIL,
          text: customerEmail(env, c, letter, meta, false) });
        await s.log("ai", "case_manager", "emailed_stage2", caseId);
      } catch (e) { await s.log("system", "email", "error_email", caseId, e.message); }
    }
  } catch (e) {
    await s.log("system", "stage2", "error_stage2", caseId, e.message);
    throw e;
  }
}
