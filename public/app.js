// Shared front-end helpers + the free check flow.
const $ = (id) => document.getElementById(id);

async function compressImage(file, maxSide = 1600, quality = 0.82) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    return { mediaType: "image/jpeg", data: dataUrl.split(",")[1] };
  } finally { URL.revokeObjectURL(url); }
}
window.compressImage = compressImage;

async function api(path, body) {
  const res = await fetch(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({ error: "Unexpected response" }));
  if (!res.ok) throw new Error(data.error || "Something went wrong");
  return data;
}
window.api = api;

function esc(s) { const d = document.createElement("div"); d.textContent = s ?? ""; return d.innerHTML; }
window.esc = esc;

async function loadCounter() {
  const el = $("counter"); if (!el) return;
  try {
    const c = await api("/api/counter");
    if (c.ai_share !== null) el.textContent = `${c.ai_share}% of the ${c.ai + c.human} actions running this business were taken by AI`;
  } catch { /* keep default */ }
}
loadCounter();

let current = null;

const form = $("checkForm");
if (form) {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const files = [...$("photos").files].slice(0, 3);
    const err = $("checkError"); err.classList.add("hidden");
    if (!files.length) return;
    const btn = $("checkBtn"); btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span>Reading your ticket… (about 20 seconds)';
    try {
      const images = await Promise.all(files.map((f) => compressImage(f)));
      const answers = {
        country: $("country").value,
        confirmed_facts: [...document.querySelectorAll('input[name=facts]:checked')].map((x) => x.value),
        story: $("story").value.trim(),
      };
      current = await api("/api/check", { images, answers });
      showResult(current.analysis);
    } catch (ex) {
      err.textContent = ex.message; err.classList.remove("hidden");
    } finally {
      btn.disabled = false; btn.textContent = "Check my ticket free";
    }
  });

  document.querySelectorAll("[data-tier]").forEach((b) => b.addEventListener("click", async () => {
    const err = $("buyError"); err.classList.add("hidden");
    if (!$("consent").checked) { err.textContent = "Please tick the box above first."; err.classList.remove("hidden"); return; }
    b.disabled = true;
    try {
      const extra = $("extra").value.trim();
      if (extra) await api("/api/answers", { id: current.id, token: current.token, extra });
      const { url } = await api("/api/checkout", { id: current.id, token: current.token, tier: b.dataset.tier, consent: true });
      location.href = url;
    } catch (ex) { err.textContent = ex.message; err.classList.remove("hidden"); b.disabled = false; }
  }));
}

function showResult(a) {
  form.classList.add("hidden");
  $("result").classList.remove("hidden");
  const labels = { strong: "Strong case", possible: "Worth a try", weak: "Weak case", out_of_scope: "Not one for us" };
  const o = $("overall"); o.textContent = labels[a.overall] || a.overall; o.className = `badge ${a.overall}`;
  $("summary").textContent = a.summary || "";
  $("grounds").innerHTML = (a.grounds || []).map((g) => `<li><span class="badge ${esc(g.strength)}">${esc(g.strength)}</span> <b>${esc(g.title)}</b>: ${esc(g.why)}${g.needs ? `<br><span class="muted">Needs: ${esc(g.needs)}</span>` : ""}</li>`).join("") || "<li>None found.</li>";
  const d = a.deadline || {};
  $("deadline").textContent = d.date ? `${d.date}, ${d.what || ""} (${d.confidence === "stated_on_ticket" ? "from your ticket" : "estimated: check your ticket"})` : (d.what || "Check the date on your ticket.");
  $("route").textContent = a.route || "";
  $("payInstead").classList.toggle("hidden", !a.pay_instead);
  if (a.questions?.length) {
    $("questionsBox").classList.remove("hidden");
    $("questions").innerHTML = a.questions.map((q) => `<li>${esc(q)}</li>`).join("");
  }
  const buyable = a.overall !== "out_of_scope" && a.readable !== false;
  document.querySelector(".tiers").classList.toggle("hidden", !buyable);
  $("result").scrollIntoView({ behavior: "smooth" });
}
