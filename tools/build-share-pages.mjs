// Build step (runs on Netlify before each deploy).
// The site is one page (index.html) that draws every address in the browser.
// Facebook, WhatsApp and the like do not run the page's script, so they only
// ever saw the home page's title and picture. This script writes a copy of
// index.html for each exhibition, artist and section, with that page's own
// title, description and picture in the <head>. The page itself is unchanged.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const BASE = "https://hanina.org";

// Read the SITE data object out of index.html (it is a JS object literal).
function extractSite(src) {
  const start = src.indexOf("const SITE = ");
  if (start < 0) throw new Error("SITE data not found in index.html");
  let i = src.indexOf("{", start), depth = 0, q = null;
  for (let j = i; j < src.length; j++) {
    const c = src[j], n = src[j + 1];
    if (q) { if (c === "\\") { j++; continue; } if (c === q) q = null; continue; }
    if (c === "/" && n === "*") { j = src.indexOf("*/", j + 2) + 1; continue; }
    if (c === "/" && n === "/" ) { j = src.indexOf("\n", j); continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if (c === "{") depth++;
    if (c === "}" && --depth === 0) return vm.runInNewContext("(" + src.slice(i, j + 1) + ")");
  }
  throw new Error("SITE data not closed");
}
const SITE = extractSite(html);

const SITE_NAME = "גלריה חנינא – מקום לאמנות עכשווית";
const DEFAULT_DESC = "גלריה חנינא – גלריה שיתופית לאמנות עכשווית בקריית המלאכה, תל אביב. תערוכות, אמנים וארכיון תערוכות משנת 2008.";
const PAGE_TITLES = { now: "תערוכה נוכחית", about: "אודות", artists: "אמני חנינא", archive: "ארכיון תערוכות", press: "כתבות", shop: "חנות", contact: "צור קשר" };
const slugOf = a => (a.nameEn || a.id).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const abs = p => (!p ? "" : /^https?:/.test(p) ? p : BASE + "/" + p.replace(/^\/+/, ""));
const exists = p => p && !/^https?:/.test(p) && fs.existsSync(path.join(ROOT, p.replace(/^\/+/, "")));

function setTag(doc, re, replacement) {
  if (!re.test(doc)) throw new Error("tag not found: " + re);
  return doc.replace(re, replacement);
}

function page(urlPath, title, desc, image) {
  let doc = html;
  const url = BASE + urlPath;
  doc = setTag(doc, /<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  doc = setTag(doc, /<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(desc)}">`);
  doc = setTag(doc, /<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`);
  doc = setTag(doc, /<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${url}">`);
  doc = setTag(doc, /<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(title)}">`);
  doc = setTag(doc, /<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(desc)}">`);
  if (image) {
    // The page's own picture: its size is not known here, so drop the fixed 1200×630 size tags.
    doc = setTag(doc, /<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${abs(image)}">`);
    doc = doc.replace(/<meta property="og:image:width" content="[^"]*">\n?/, "").replace(/<meta property="og:image:height" content="[^"]*">\n?/, "");
    doc = setTag(doc, /<meta property="og:image:alt" content="[^"]*">/, `<meta property="og:image:alt" content="${esc(title)}">`);
    doc = setTag(doc, /<meta name="twitter:image" content="[^"]*">/, `<meta name="twitter:image" content="${abs(image)}">`);
  }
  const dir = path.join(ROOT, urlPath);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), doc);
  return urlPath;
}

const out = [];
for (const x of SITE.archive || []) {
  const ar = (x.artists || []).join(", ");
  const title = x.title + (ar ? " – " + ar : "") + " | גלריה חנינא";
  const tx = (x.text && x.text[0]) || "";
  const desc = tx ? tx.replace(/\s+/g, " ").slice(0, 150) + "…" : "תערוכה בגלריה חנינא" + (ar ? ": " + ar : "");
  out.push(page(`/exhibitions/${x.id}/`, title, desc, exists(x.img) ? x.img : null));
}
for (const a of SITE.artists || []) {
  const title = a.name + " – " + a.nameEn + " | גלריה חנינא";
  const desc = a.name + " (" + a.nameEn + "), אמן/ית בגלריה חנינא – מקום לאמנות עכשווית, תל אביב: עבודות וקורות חיים.";
  const img = [a.img, a.portrait].find(exists) || null;
  out.push(page(`/artists/${slugOf(a)}/`, title, desc, img));
}
for (const [k, t] of Object.entries(PAGE_TITLES)) out.push(page(`/${k}/`, t + " | גלריה חנינא", DEFAULT_DESC, null));
console.log(`share pages written: ${out.length}`);
