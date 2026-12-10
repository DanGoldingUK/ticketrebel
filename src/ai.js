// The AI agents. Each agent is a Claude call with a narrow job and a strict output format.
import { RULES } from "./rules.js";

const API = "https://api.anthropic.com/v1/messages";

async function post(env, body) {
  const res = await fetch(env.ANTHROPIC_BASE_URL || API, {
    method: "POST",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: env.MODEL || "claude-sonnet-5-5", ...body }),
  });
  if (!res.ok) throw new Error(`Claude API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

async function callClaude(env, { system, content, maxTokens = 2000 }) {
  const data = await post(env, { max_tokens: maxTokens, system, messages: [{ role: "user", content }] });
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  return { text, usage: data.usage || {} };
}

// Structured output: we offer a "submit" tool and ask the model to use it, so the answer usually
// arrives as already-parsed JSON. If it answers in text instead, we parse that. One retry on failure.
export async function callClaudeJson(env, { system, content, maxTokens = 2000, schema = null, required = [] }) {
  let last;
  for (let attempt = 0; attempt < 2; attempt++) {
    const msgContent = attempt === 0 ? content
      : [...content, { type: "text", text: "IMPORTANT: call the submit tool with ONE valid JSON object. Keep strings short and escape any quote marks." }];
    let data;
    try {
      data = await post(env, {
        max_tokens: maxTokens * (attempt + 1),
        system: system + "\n\nSubmit your answer by calling the submit tool, with the JSON object described above as its input.",
        messages: [{ role: "user", content: msgContent }],
        tools: [{ name: "submit", description: "Submit the final answer as a JSON object.", input_schema: schema || { type: "object", additionalProperties: true } }],
      });
    } catch (e) { last = e; if (/Claude API 4(01|03|04)/.test(e.message)) throw e; continue; }
    const call = (data.content || []).find((b) => b.type === "tool_use" && b.name === "submit");
    let result = null;
    if (call && call.input && Object.keys(call.input).length) result = unwrap(call.input);
    else {
      const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
      try { result = unwrap(extractJson(text)); } catch { last = new Error(`No usable answer from model (stop_reason=${data.stop_reason}): ${text.slice(0, 120)}`); }
    }
    if (result) {
      const missing = required.filter((k) => !(k in result));
      if (!missing.length) return { result, usage: data.usage || {} };
      last = new Error(`Answer missing ${missing.join(", ")}; got keys: ${Object.keys(result).join(", ").slice(0, 120)}`);
    }
  }
  throw last;
}

// Models sometimes wrap the object, e.g. {"answer": {...}} or {"input": "{...}"}. Unwrap one level.
function unwrap(obj) {
  const keys = Object.keys(obj);
  if (keys.length === 1) {
    const v = obj[keys[0]];
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
    if (typeof v === "string" && v.trim().startsWith("{")) { try { return JSON.parse(v); } catch { /* keep */ } }
  }
  return obj;
}

export function extractJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("No JSON in model output");
  return JSON.parse(text.slice(start, end + 1));
}

const today = () => new Date().toISOString().slice(0, 10);

// ---------- Agent 1+2: Intake + Case analyst (one vision call) ----------
export async function analyseTicket(env, { images, answers }) {
  const system = `You are the Intake and Case Analyst agents of TicketRebel, a UK service that helps drivers write
parking appeals. You are not a lawyer and never give legal advice. Today is ${today()}.
${RULES}
Read the ticket image(s) and the customer's answers. Output ONLY a JSON object, no prose, with this shape:
{
 "readable": true|false,
 "ticket": {
   "kind": "private_charge" | "council_pcn" | "out_of_scope" | "unknown",
   "notice_type": "e.g. Notice to Driver (windscreen), Notice to Keeper (postal), Council PCN (windscreen), Council PCN (postal/camera), Notice to Owner, Debt collector letter, Other",
   "issuer": string|null, "trade_association": "BPA"|"IPC"|null, "reference": string|null,
   "registration": string|null, "contravention_date": "YYYY-MM-DD"|null, "issue_date": "YYYY-MM-DD"|null,
   "contravention": string|null, "location": string|null,
   "amount_gbp": number|null, "discount_amount_gbp": number|null, "discount_until": "YYYY-MM-DD"|null
 },
 "deadline": {"date": "YYYY-MM-DD"|null, "what": "short description of the next deadline", "confidence": "stated_on_ticket"|"estimated"|"unknown"},
 "grounds": [ {"title": "short", "strength": "strong"|"possible"|"weak", "why": "one or two plain sentences", "needs": "fact or evidence still needed, or null"} ],
 "overall": "strong"|"possible"|"weak"|"out_of_scope",
 "summary": "2-3 plain-English sentences for the customer: what this ticket is and our honest view",
 "route": "plain steps for where/how the appeal is submitted (operator/council first, then POPLA/IAS or tribunal)",
 "questions": ["up to 3 short questions whose answers would strengthen the appeal"],
 "pay_instead": true|false
}
Rules: only rely on what is visible or what the customer said. If the image is not a parking ticket or unreadable,
set readable=false and overall="out_of_scope" or "weak" with a helpful summary. Be honest: if weak, say paying the
discount may be cheaper (pay_instead=true). Scotland/Northern Ireland: say we give general guidance only.`;

  const content = [];
  for (const img of images) {
    content.push({ type: "image", source: { type: "base64", media_type: img.mediaType || "image/jpeg", data: img.data } });
  }
  content.push({ type: "text", text: `Customer answers (as provided, unverified):\n${JSON.stringify(answers, null, 2)}` });
  return callClaudeJson(env, { system, content, maxTokens: 3000, required: ["overall", "summary", "ticket"] });
}

// ---------- Agent 3: Writer ----------
export async function writeLetter(env, { ticket, analysis, answers, stage = 1, reply = null }) {
  const stageText = stage === 1
    ? "Write the FIRST-STAGE appeal: to the private operator, or an informal challenge / formal representations to the council, whichever fits the notice."
    : "Write the SECOND-STAGE appeal: to POPLA or IAS for a private charge, or the tribunal (London Tribunals / Traffic Penalty Tribunal) or formal representations for a council PCN, responding point by point to the rejection below.";
  const system = `You are the Writer agent of TicketRebel. You draft UK parking appeal letters for the customer to send
themselves. You are not a lawyer. Today is ${today()}.
${RULES}
${stageText}
Output ONLY JSON: {"letter": "the full letter text, plain text, with [square-bracket placeholders] ONLY for the customer's name/address/signature",
"send_to": "who to send it to and how, plain English", "checklist": ["evidence to attach", "..."], "deadline_note": "one sentence"}
The letter must: quote the notice reference and registration if known; number its points; use only confirmed facts;
for private charges, write as "the registered keeper" and do not identify the driver unless the customer said they
want to; be firm, polite and under 450 words; end by requesting cancellation (and, for private charges, that if
rejected they provide the POPLA/IAS code).`;
  const content = [{ type: "text", text: JSON.stringify({ ticket, analysis, customer_answers: answers, operator_reply: reply }, null, 2) }];
  return callClaudeJson(env, { system, content, maxTokens: 3000, required: ["letter"] });
}

// ---------- Agent 4: Critic ----------
export async function critiqueLetter(env, { letter, ticket, analysis, answers }) {
  const system = `You are the Critic agent of TicketRebel. Your only job is to stop bad letters going out.
${RULES}
Check the draft letter against the ticket data and the customer's answers. Flag: any fact not supported by the
ticket or the answers (invented times, payments, emergencies, evidence, driver identity); legal claims that
contradict the rules above or are stated with false certainty; claims of being a lawyer; mixing up the private and
council systems; threats or rudeness; anything over 450 words.
Output ONLY JSON: {"ok": true|false, "issues": ["..."], "revised_letter": "a corrected full letter if ok is false, else null"}`;
  const content = [{ type: "text", text: JSON.stringify({ ticket, analysis, customer_answers: answers, draft_letter: letter }, null, 2) }];
  return callClaudeJson(env, { system, content, maxTokens: 3000, required: ["ok"] });
}

// ---------- Agent 5 helper: read an operator/council reply (image or text) ----------
export async function readReply(env, { images = [], text = "" }) {
  const system = `You read a reply a UK driver received about a parking appeal. Output ONLY JSON:
{"outcome": "cancelled"|"rejected"|"reduced"|"other", "summary": "one sentence", "reply_text": "the key text of the reply, transcribed",
 "popla_or_ias_code": string|null, "next_deadline": "YYYY-MM-DD"|null}`;
  const content = images.map((img) => ({ type: "image", source: { type: "base64", media_type: img.mediaType || "image/jpeg", data: img.data } }));
  content.push({ type: "text", text: text ? `Reply text pasted by customer:\n${text}` : "See image(s)." });
  return callClaudeJson(env, { system, content, maxTokens: 1500, required: ["outcome", "summary"] });
}

// ---------- CEO agent: daily digest ----------
export async function ceoDigest(env, { stats }) {
  const system = `You are the CEO agent of TicketRebel, an AI-run UK parking appeal business with one human founder who only
approves things. How the business runs (so you don't ask for approvals that aren't needed): video scripts are drafted at 08:00 and turned into
finished videos automatically at about 08:30 by a GitHub job, then emailed to the founder, who only uploads them. Scripts
never need approval. Use video_pipeline_last_48h to report which videos were emailed, failed (with the reason) or skipped.
Use errors_last_24h_detail to say WHICH agent/step failed and whether it looks like a one-off (e.g. during setup) or ongoing.
Write today's digest for the founder: max 200 words, plain text. Start with a one-line verdict.
Then key numbers, anything broken or risky, and at most 3 decisions you need from the founder, each answerable yes/no.
Never invent numbers: use only the stats given.`;
  const { text, usage } = await callClaude(env, { system, content: [{ type: "text", text: JSON.stringify(stats, null, 2) }], maxTokens: 800 });
  return { result: text.trim(), usage };
}

// ---------- Marketing agent: daily short-video scripts (drafts for founder approval) ----------
export async function marketingScripts(env, { recentTitles = [], guides = [] }) {
  const system = `You are the Marketing agent of TicketRebel (ticketrebel.co.uk), an AI-run UK service that checks parking
tickets for free and writes appeal letters. The business is openly run by AI agents with one human founder; that's part
of the story and fine to mention. Today is ${today()}.
${RULES}
Write TWO short vertical-video scripts (TikTok / YouTube Shorts / Reels, 30 to 45 seconds spoken, about 90 to 120 words each)
that genuinely help UK drivers. Pick two DIFFERENT angles from: a specific rule drivers don't know (e.g. 14-day Notice
to Keeper timing, grace periods, not having to name the driver), the new government parking code, a specific operator's
appeal route, council PCN deadlines, "should you pay or fight", or the AI-run-business story.
Hard rules: use ONLY facts in the knowledge base above; no invented statistics, cases or quotes; no promises of winning;
never say "fine" for private parking charges (they're charges/invoices); not legal advice; end with a light call to
action to the free check at ticketrebel.co.uk. Avoid repeating these recent titles: ${JSON.stringify(recentTitles)}.
Guide pages you can point people to: ${JSON.stringify(guides)}.
The "script" is exactly what the voiceover reads, so it MUST start with the hook sentence, use plain spoken English, and
say the web address as "ticketrebel.co.uk". Number sentences from 0 (a sentence ends with . ? or !).
"scenes" plans the visuals: 4 to 6 scenes, each starting at a sentence number ("start_sentence", first one 0, increasing).
Scene types (keep every text short; it must fit on a phone screen):
 {"type":"title","big":["2-3 SHORT LINES","IN CAPS"],"stamp":"optional short red stamp","start_sentence":0}
 {"type":"card","head":"ONE WORD","color":"red|blue|green|ink","title":"short title","rows":[{"label":"Who","value":"max 28 chars"}] (max 3 rows)}
 {"type":"compare","heading":"SHORT","left":{"head":"COUNCIL","color":"blue","items":["max 4 short items"]},"right":{"head":"PRIVATE","color":"red","items":[...]},"highlight":"left|right|null"}
 {"type":"checklist","heading":"SHORT HEADING","items":["max 4 short items"]}
 {"type":"flow","heading":"SHORT","rows":[{"from":"PRIVATE","to":"POPLA / IAS","note":"short","color":"red"}] (max 2 rows)}
 {"type":"number","heading":"SHORT","number":"28","unit":"DAYS","note":"short"}
 {"type":"cta"} (always last, at the sentence that mentions ticketrebel.co.uk)
Example times, plates or numbers in visuals must be marked as examples or come from the knowledge base.
Output ONLY JSON: {"scripts": [{"title": "internal title", "hook": "first 2 seconds, spoken", "script": "full spoken script",
"on_screen_text": ["short captions shown on screen, in order"], "youtube_title": "searchable YouTube title under 90 characters, using words people search for (e.g. 'parking charge', 'UK', the operator's name) and a hint of the hook", "caption": "post caption under 150 characters", "hashtags": ["#..."],
"facts_used": ["each fact from the knowledge base the script relies on"], "scenes": [ ...as above... ]}]}`;
  return callClaudeJson(env, { system, content: [{ type: "text", text: "Write today's two scripts." }], maxTokens: 5000, required: ["scripts"] });
}
