// Guide content for ticketrebel.co.uk/guides. Written in our own words; every fact has a source below.
// Rebuild with: node scripts/build-guides.mjs

export const UPDATED = "5 December 2026";

const S = {
  popla2024: ["POPLA annual report 2024", "https://www.popla.co.uk/news/popla-publishes-annual-report-for-2024"],
  pofa: ["Protection of Freedoms Act 2012, Schedule 4 (legislation.gov.uk)", "https://www.legislation.gov.uk/ukpga/2012/9/schedule/4"],
  govNews: ["GOV.UK: new Private Parking Code announcement (19 October 2026)", "https://www.gov.uk/government/news/pm-puts-the-brakes-on-rip-off-parking-charges-and-car-scams"],
  govResponse: ["GOV.UK: Private Parking Code of Practice, government response", "https://www.gov.uk/government/consultations/private-parking-code-of-practice/outcome/private-parking-code-of-practice-government-response"],
  memo: ["GOV.UK: Private Parking Code of Practice 2026, explanatory memorandum", "https://www.gov.uk/government/publications/private-parking-code-of-practice-2026-explanatory-memorandum/private-parking-code-of-practice-2026-explanatory-memorandum"],
  lexis: ["LexisNexis: government response and issue timetable (21 October 2026)", "https://www.lexisnexis.co.uk/legal/news/mhclg-publishes-government-response-to-private-parking-code-consultation"],
  rac: ["RAC: record 16.9 million private parking tickets", "https://www.rac.co.uk/drive/news/motoring-news/record-17-million-private-parking-tickets-issued/"],
  pe: ["Parkingeye: about us and BPA membership", "https://www.parkingeye.co.uk/about-us/statistics/"],
  apcoa: ["APCOA: BPA Approved Operator Scheme", "https://www.apcoa.co.uk/archive/"],
  smart: ["Smart Parking: pay or appeal a parking charge", "https://www.smartparking.com/uk/?p=7907"],
  popla: ["POPLA (Parking on Private Land Appeals)", "https://www.popla.co.uk/"],
  ias: ["IAS (Independent Appeals Service)", "https://www.theias.org/"],
  fleet: ["Fleet News: London PCNs and tribunal outcomes 2025/26", "https://www.fleetnews.co.uk/news/pcn-rise-with-101-million-tickets-issued-in-a-year"],
  tpt: ["Traffic Penalty Tribunal", "https://www.trafficpenaltytribunal.gov.uk/"],
  lt: ["London Tribunals", "https://www.londontribunals.gov.uk/"],
  ca: ["Citizens Advice", "https://www.citizensadvice.org.uk/"],
};

// Shared sections for private operators.
const pofaSection = `<h2>First check: did the letter arrive in time?</h2>
<p>If you're the registered keeper and nobody has said who was driving, the operator can only make <em>you</em> liable if it followed the timing rules in Schedule 4 of the Protection of Freedoms Act 2012:</p>
<ul>
<li><b>Camera (ANPR) tickets with nothing left on the windscreen:</b> the Notice to Keeper must be <i>given</i> within 14 days of the parking event. A posted notice is treated as given on the second working day after posting.</li>
<li><b>Tickets left on the windscreen first:</b> the Notice to Keeper can't be given earlier than 28 days, or later than 56 days, after the windscreen notice.</li>
</ul>
<p>Compare the parking date with the date on the letter. If the timing is out, a keeper appeal that doesn't name the driver is often strong. You don't have to tell a private parking company who was driving.</p>`;

const groundsSection = `<h2>Other grounds that often work</h2>
<ul>
<li><b>You paid, or had a permit</b>, but the machine or app recorded it wrongly (for example, a mistyped registration). Send the receipt or app screenshot.</li>
<li><b>Grace periods.</b> The industry code gives a minimum 5 minutes to decide whether to stay, and 10 minutes after your paid or allowed time ends.</li>
<li><b>Signs</b> that were missing, too small to read, unlit, hidden or contradictory. Take photos if you can go back.</li>
<li><b>A broken payment machine or app,</b> a breakdown, or a medical emergency.</li>
<li><b>Two visits read as one</b> (a "double dip"): you left and came back, and the cameras missed it.</li>
<li><b>You were a genuine customer.</b> Some shops will ask the operator to cancel if you show a receipt.</li>
</ul>
<p>Only use grounds that are true. Inventing evidence can turn a parking dispute into something much worse.</p>`;

const processSection = (assoc, service, serviceSrc) => `<h2>How the appeal works</h2>
<ol>
<li><b>Appeal to the operator first,</b> using the appeal address or web page printed on your notice. Do it within 28 days, and ideally within 14 so you keep the reduced amount if you lose.</li>
<li><b>If they reject it,</b> the rejection letter should include a code for the independent appeals service. For ${assoc} members that's <a href="${serviceSrc}">${service}</a>. Use the deadline printed on that letter.</li>
<li><b>Don't pay if you're going to the independent appeal.</b> Paying normally ends the appeal.</li>
<li><b>Never ignore court papers.</b> A letter of claim or a county court claim form needs a reply in time. Get advice from <a href="${S.ca[1]}">Citizens Advice</a>.</li>
</ol>`;

const newCodeNote = `<h2>The new government code</h2>
<p>A statutory Private Parking Code of Practice was laid before Parliament on 20 October 2026. It keeps the £100 cap, says honest mistakes, emergencies and broken machines should lead to cancellation on appeal, and limits minor errors such as a mistyped registration to £20. It comes into force 21 days after it's issued; it was due to be issued on 30 November 2026. <a href="/guides/new-private-parking-code">What the new code means for you →</a></p>`;

function operator({ slug, name, short, assoc, service, serviceSrc, assocNote, sites, specific, sources }) {
  return {
    slug, title: `How to appeal a ${name} parking charge (2026)`,
    description: `Got a ${short} Parking Charge Notice? Check the deadline, the timing rules, and the grounds that work, then appeal to ${short} and, if needed, ${service}. Free AI ticket check.`,
    listTitle: `${name}`, listBlurb: `${assoc} member · independent appeal: ${service}`,
    body: `<p class="stamp">Updated ${UPDATED}</p>
<h1>How to appeal a ${name} parking charge</h1>
<p>${short} runs ${sites}. Its Parking Charge Notice is a private invoice, not a council fine or a criminal penalty, and you have the right to appeal it.</p>
<dl class="facts">
<dt>Who they are</dt><dd>${name}, a private parking operator</dd>
<dt>Trade association</dt><dd>${assoc}. ${assocNote}</dd>
<dt>Independent appeal if they say no</dt><dd><a href="${serviceSrc}">${service}</a> (free for drivers)</dd>
<dt>Maximum charge</dt><dd>£100 under the industry code (often reduced to £60 if paid within 14 days)</dd>
</dl>
${specific}
${pofaSection}
${groundsSection}
${processSection(assoc, service, serviceSrc)}
<div class="cta"><b>Not sure if yours is worth fighting?</b> Upload a photo of your ${short} notice and our AI tells you free: your deadline, your grounds, and an honest view of your chances. <a class="btn" href="/#check">Check my ticket free</a></div>
${newCodeNote}`,
    sources: [...sources, S.pofa, S.popla2024],
  };
}

export const GUIDES = [
  operator({
    slug: "uk-cpm", name: "UK Car Park Management (UK CPM)", short: "UK CPM", assoc: "IPC", service: "the IAS", serviceSrc: S.ias[1],
    assocNote: "UK CPM's notices state that it operates under the International Parking Community's Code of Practice.",
    sites: "enforcement on private land including residential developments, private roads and commercial sites, often using postal notices with camera photos",
    specific: `<h2>Things to look at on a UK CPM notice</h2>
<ul><li>Many UK CPM charges are for "No Parking at Any Time" on private roads and estates. Check what the signs at that exact spot actually say, and whether they're readable from where you stopped.</li>
<li>Look at the <b>date of the event</b> and the <b>date of the notice</b>. If the notice came by post with no windscreen ticket, the 14-day rule below matters a lot.</li>
<li>If you live there or were visiting a resident, your lease or tenancy may give you a right to park that the operator can't override. Mention it and attach the relevant clause.</li></ul>`,
    sources: [S.ias],
  }),
  operator({
    slug: "parkingeye", name: "ParkingEye", short: "ParkingEye", assoc: "BPA", service: "POPLA", serviceSrc: S.popla[1],
    assocNote: "ParkingEye says on its website that it's a member of the British Parking Association and its Approved Operator Scheme.",
    sites: "camera (ANPR) car parks at supermarkets, retail parks, hospitals, universities and leisure sites",
    specific: `<h2>Things to look at on a ParkingEye notice</h2>
<ul><li>Almost all ParkingEye charges come from number-plate cameras, so the notice usually arrives by post. Check it arrived within the 14-day window (below).</li>
<li>Many ParkingEye sites use free-but-time-limited stays or pay-by-plate terminals. A mistyped plate or a short overstay is common, and both have strong grounds under the industry code.</li>
<li>If you were shopping, ask the store for help with your receipt. Retailers can ask the operator to cancel.</li></ul>`,
    sources: [S.pe, S.popla],
  }),
  operator({
    slug: "euro-car-parks", name: "Euro Car Parks", short: "Euro Car Parks", assoc: "BPA", service: "POPLA", serviceSrc: S.popla[1],
    assocNote: "Check the BPA logo on your notice; the rejection letter will name POPLA if it applies.",
    sites: "retail, commercial and town-centre car parks, many with pay-by-app or pay-by-plate machines",
    specific: `<h2>Things to look at on a Euro Car Parks notice</h2>
<ul><li>Payment problems are the most common issue: an app payment against the wrong car, a mistyped registration, or a machine that didn't take card. Gather the bank statement line or app record.</li>
<li>Check whether the notice is a windscreen ticket followed by a letter, or a camera notice by post. Different timing rules apply (below).</li></ul>`,
    sources: [S.popla],
  }),
  operator({
    slug: "horizon-parking", name: "Horizon Parking", short: "Horizon", assoc: "BPA", service: "POPLA", serviceSrc: S.popla[1],
    assocNote: "Check the BPA logo on your notice; the rejection letter will name POPLA if it applies.",
    sites: "supermarket, retail and residential car parks, mostly with camera enforcement",
    specific: `<h2>Things to look at on a Horizon notice</h2>
<ul><li>Many Horizon charges are camera overstays at supermarket car parks. Compare the entry and exit times with your receipt or bank statement. Missed re-entries ("double dips") happen.</li>
<li>Check the notice's wording carefully against the timing and content rules in the Protection of Freedoms Act (below). Small errors can matter for keeper liability.</li></ul>`,
    sources: [S.popla],
  }),
  operator({
    slug: "apcoa", name: "APCOA Parking", short: "APCOA", assoc: "BPA", service: "POPLA", serviceSrc: S.popla[1],
    assocNote: "APCOA describes itself as a BPA member under the Approved Operator Scheme.",
    sites: "car parks at hospitals, railway stations, airports and town centres across the UK",
    specific: `<h2>Things to look at on an APCOA notice</h2>
<ul><li>Hospital parking: if you overstayed because an appointment overran, a relative was admitted, or there was an emergency, say so and attach evidence (an appointment letter, or a discharge time). The new government code says emergencies should lead to cancellation.</li>
<li>Station car parks can be covered by railway byelaws instead of a private contract. If your notice mentions byelaws, the process is different, so check the notice wording before appealing.</li></ul>`,
    sources: [S.apcoa, S.popla],
  }),
  operator({
    slug: "smart-parking", name: "Smart Parking", short: "Smart Parking", assoc: "IPC", service: "the IAS (or POPLA, if your letter says so)", serviceSrc: S.ias[1],
    assocNote: "Smart Parking's website says it's a member of the IPC Approved Operator Scheme, but the same page still refers drivers to POPLA. Use whichever service your rejection letter names, and its deadline.",
    sites: "camera-controlled retail, leisure and tourist car parks",
    specific: `<h2>Things to look at on a Smart Parking notice</h2>
<ul><li>Smart Parking sites are usually camera-only with pay machines or apps, so payment records and the 14-day postal timing (below) are the key checks.</li>
<li>Because of the mixed information about which appeals service applies, read your rejection letter carefully and follow the service and deadline it gives.</li></ul>`,
    sources: [S.smart, S.ias, S.popla],
  }),
  {
    slug: "council-pcn", title: "How to appeal a council Penalty Charge Notice (England and Wales, 2026)",
    description: "Council parking, bus lane or moving traffic PCN? How informal challenges, formal representations and the tribunals work, with deadlines. Free AI ticket check.",
    listTitle: "Council PCNs (parking, bus lanes, moving traffic)", listBlurb: "Informal challenge → formal representations → tribunal",
    body: `<p class="stamp">Updated ${UPDATED}</p>
<h1>How to appeal a council Penalty Charge Notice</h1>
<p>A council Penalty Charge Notice (PCN) is a civil penalty under the Traffic Management Act 2004. It's a different system from private parking charges, with different deadlines and its own independent tribunals.</p>
<dl class="facts">
<dt>Issued by</dt><dd>Your local council, or TfL in London</dd>
<dt>Independent appeal</dt><dd><a href="${S.lt[1]}">London Tribunals</a> in London; the <a href="${S.tpt[1]}">Traffic Penalty Tribunal</a> for the rest of England and for Wales</dd>
<dt>Win rate</dt><dd>48.9% of London Tribunals appeals heard by an adjudicator in 2025/26 were won by the driver (<a href="${S.fleet[1]}">Fleet News</a>)</dd>
</dl>
<h2>If the PCN was put on your windscreen or handed to you</h2>
<ol><li><b>Informal challenge:</b> usually online. Doing it within 14 days normally keeps the 50% discount open if they reject it (check the council's reply).</li>
<li><b>Notice to Owner:</b> if you don't pay, the council writes to the registered keeper. You then have 28 days to make <b>formal representations</b>.</li>
<li><b>Tribunal:</b> if formal representations are rejected, you can appeal to the tribunal within 28 days of the Notice of Rejection. It's free to appeal.</li></ol>
<h2>If the PCN came by post (camera, bus lane, moving traffic)</h2>
<p>The postal PCN is the formal stage: make representations within 28 days. The discount period on camera PCNs is usually 21 days, so check your notice.</p>
<h2>The legal grounds</h2>
<ul><li>The contravention didn't happen.</li><li>You weren't the owner at the time.</li><li>The vehicle was taken without consent.</li><li>You're a hire firm with a signed hire agreement.</li><li>The penalty is more than the amount that applies.</li><li>The council made a procedural mistake.</li><li>The traffic order is invalid.</li></ul>
<p>Councils can also cancel for "compelling reasons" such as an emergency or a breakdown, even when none of the legal grounds applies.</p>
<h2>What usually wins</h2>
<ul><li>Missing, worn or unclear signs and road markings: photograph them.</li><li>A valid permit or blue badge that was displayed.</li><li>Loading or unloading where it's allowed.</li><li>Wrong details on the PCN: the vehicle, location, date or contravention code.</li></ul>
<div class="cta"><b>Got a council PCN?</b> Upload a photo and our AI tells you your deadline and grounds for free. <a class="btn" href="/#check">Check my ticket free</a></div>`,
    sources: [S.lt, S.tpt, S.fleet],
  },
  {
    slug: "new-private-parking-code", title: "The new Private Parking Code of Practice explained (2026)",
    description: "What the government's statutory private parking code changes for drivers: grace periods, £20 cap for minor errors, cancellations for honest mistakes, and when it starts.",
    listTitle: "The new Private Parking Code explained", listBlurb: "What changes for drivers, and when",
    body: `<p class="stamp">Updated ${UPDATED}</p>
<h1>The new Private Parking Code of Practice, explained</h1>
<p>After years of delay, the government's own statutory code for private parking companies is close to coming into force. Here's what changes, and what it means if you've got a ticket now.</p>
<dl class="facts">
<dt>Laid before Parliament</dt><dd>20 October 2026</dd>
<dt>Due to be issued</dt><dd>30 November 2026, if neither House objected (<a href="${S.lexis[1]}">LexisNexis</a>)</dd>
<dt>Comes into force</dt><dd>21 days after it's issued. We'll update this page when the date is confirmed.</dd>
<dt>Applies to</dt><dd>Private parking operators in England, Scotland and Wales</dd>
</dl>
<h2>What it changes</h2>
<ul><li><b>Time to decide:</b> at least 5 minutes to decide whether to park, and 10 minutes to leave after your time ends.</li>
<li><b>Honest mistakes forgiven:</b> stopping briefly to check directions, emergencies, breakdowns and broken payment machines should lead to cancellation on appeal.</li>
<li><b>£20 maximum for minor errors</b> such as a mistyped registration or a forgotten permit, on appeal.</li>
<li><b>£100 cap kept</b> on parking charges.</li>
<li><b>Real consequences:</b> operators who break the code risk losing access to DVLA keeper data, which they need to send tickets by post.</li></ul>
<p>Source: <a href="${S.govNews[1]}">GOV.UK announcement</a>. When it comes into force, the government code replaces the industry's own "Sector Single Code", which operators' existing sites must meet by 31 December 2026 anyway (<a href="${S.memo[1]}">explanatory memorandum</a>).</p>
<h2>I've got a ticket now. Does this help me?</h2>
<p>Many of the same protections, including the grace periods and keying-error rules, are already in the industry code, so you can rely on them today. Once the government code is in force, appeals can point to it directly. If your ticket is for a short overstay, a mistyped registration or a broken machine, you probably have a good case either way.</p>
<div class="cta"><b>See if the new rules help with your ticket.</b> Upload a photo and our AI checks it free. <a class="btn" href="/#check">Check my ticket free</a></div>`,
    sources: [S.govNews, S.govResponse, S.memo, S.lexis, S.rac],
  },
];
