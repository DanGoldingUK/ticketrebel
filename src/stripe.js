// Stripe Checkout via the REST API. No webhook needed: we confirm payment when the customer
// returns, and a cron job sweeps recent sessions in case they closed the tab.

const API = "https://api.stripe.com/v1";

function form(obj, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v === undefined || v === null) continue;
    if (typeof v === "object") form(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

async function stripe(env, method, path, body) {
  const res = await fetch((env.STRIPE_BASE_URL || API) + path, {
    method,
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: body ? form(body).toString() : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe ${res.status}: ${data.error?.message || "error"}`);
  return data;
}

export const TIERS = {
  letter: { name: "TicketRebel appeal letter", description: "Your stage-one appeal letter, written and checked by AI, with submission steps." },
  full: { name: "TicketRebel Full Fight", description: "Stage-one letter, deadline reminders, and your second-stage appeal (POPLA, IAS or tribunal) when you get a reply." },
};

export function tierPrice(env, tier) {
  return tier === "full" ? Number(env.PRICE_FULL_PENCE || 1900) : Number(env.PRICE_LETTER_PENCE || 699);
}

export async function createCheckout(env, { caseId, token, tier, siteUrl }) {
  const t = TIERS[tier];
  return stripe(env, "POST", "/checkout/sessions", {
    mode: "payment",
    client_reference_id: caseId,
    metadata: { case_id: caseId, tier },
    line_items: { 0: { quantity: 1, price_data: { currency: "gbp", unit_amount: tierPrice(env, tier), product_data: { name: t.name, description: t.description } } } },
    success_url: `${siteUrl}/case.html?id=${caseId}&t=${token}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/case.html?id=${caseId}&t=${token}`,
    custom_text: { submit: { message: "You've asked us to start straight away. Your letter is delivered within minutes, after which the 14-day cancellation right no longer applies. Not legal advice." } },
  });
}

export function getSession(env, id) {
  return stripe(env, "GET", `/checkout/sessions/${encodeURIComponent(id)}`);
}

export async function recentPaidSessions(env, sinceSec) {
  const data = await stripe(env, "GET", `/checkout/sessions?limit=100&created[gte]=${sinceSec}&status=complete`);
  return (data.data || []).filter((s) => s.payment_status === "paid" && s.metadata?.case_id);
}
