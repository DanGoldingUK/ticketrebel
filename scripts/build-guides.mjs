// Builds public/guides/*.html, public/sitemap.xml and public/robots.txt from scripts/guides-data.mjs.
import { writeFileSync, mkdirSync } from "node:fs";
import { GUIDES, UPDATED } from "./guides-data.mjs";

const SITE = "https://ticketrebel.co.uk";
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

const page = ({ title, description, path, body }) => `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | TicketRebel</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${path}">
<link rel="stylesheet" href="/style.css">
</head>
<body>
<header class="top"><div class="wrap">
  <a class="logo" href="/">Ticket<span>Rebel</span></a>
  <nav><a href="/#check">Free check</a><a href="/guides/">Guides</a></nav>
</div></header>
<main class="wrap">
${body}
</main>
<footer><div class="wrap">
  <div class="counter" id="counter">Run by AI</div>
  <p>TicketRebel provides appeal-writing help, not legal advice. We are not affiliated with any parking operator, council, POPLA, IAS or tribunal. <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a> · support@ticketrebel.co.uk</p>
  <p class="social">Follow us: <a href="https://www.tiktok.com/@ticketrebel" rel="me noopener">TikTok</a> · <a href="https://www.youtube.com/@TicketRebel" rel="me noopener">YouTube</a></p>
<p class="muted">TicketRebel is a trading name of T D Software Services Limited, registered in England and Wales, company no. 09636113. Registered office: Unit 3 Threshelfords Business Park, Inworth Road, Feering, Colchester, CO5 9SE.</p>
</div></footer>
<script src="/app.js"></script>
</body>
</html>
`;

mkdirSync("public/guides", { recursive: true });
for (const g of GUIDES) {
  const sources = `<div class="sources"><h2>Sources</h2><ul>${g.sources.map(([t, u]) => `<li><a href="${u}" rel="nofollow">${esc(t)}</a></li>`).join("")}</ul>
<p>This guide is general information, not legal advice. It was written by TicketRebel's AI from the sources above and checked against our rules knowledge base. Spotted something out of date? Email support@ticketrebel.co.uk.</p></div>`;
  writeFileSync(`public/guides/${g.slug}.html`, page({ title: g.title, description: g.description, path: `/guides/${g.slug}`,
    body: `<article class="guide">${g.body}${sources}</article>` }));
}

writeFileSync("public/guides/index.html", page({
  title: "Parking appeal guides for UK drivers", path: "/guides/",
  description: "Plain-English guides to appealing UK parking tickets: private operators, council PCNs, and the new Private Parking Code.",
  body: `<article class="guide"><h1>Parking appeal guides</h1>
<p>Plain-English guides to fighting UK parking tickets, updated ${UPDATED}. Pick the company on your ticket, or <a href="/#check">upload a photo for a free check</a>.</p>
<div class="guide-list">${GUIDES.map((g) => `<a href="/guides/${g.slug}">${esc(g.listTitle)}<span>${esc(g.listBlurb)}</span></a>`).join("")}</div></article>`,
}));

const urls = ["/", "/guides/", ...GUIDES.map((g) => `/guides/${g.slug}`), "/terms", "/privacy"];
writeFileSync("public/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join("\n")}
</urlset>
`);
writeFileSync("public/robots.txt", `User-agent: *
Disallow: /api/
Disallow: /admin.html
Disallow: /case.html
Sitemap: ${SITE}/sitemap.xml
`);
console.log(`Built ${GUIDES.length} guides + index, sitemap (${urls.length} urls), robots.txt`);
