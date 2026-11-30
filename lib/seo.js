/*
 * Server-side helpers for SEO pages (used by Cloudflare Pages Functions).
 * Reads js/posts.js (the file the admin panel writes) without executing it.
 */

export const SITE_NAME = "AeroNotes";
export const SITE_TAGLINE = "A Student Blog on Aerospace & Space";
export const SITE_DESC = "AeroNotes is a student blog on aviation, space and aerospace engineering by Umutcan Bakırcı.";
export const AUTHOR = "Umutcan Bakırcı";
export const AUTHOR_URL = "https://www.linkedin.com/in/umutcanbak05";
export const DEFAULT_OG = "assets/og/default.jpg";

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* Parse the POSTS array written by postToCode() in js/main.js:
 *   {\n    key: <JSON>,\n ...    content: `...`\n  },
 * Template-literal escapes (\` \${ \\) are undone. */
export function parsePosts(text) {
  const start = text.search(/const POSTS = \[\r?\n/);
  if (start < 0) return [];
  const posts = [];
  let i = text.indexOf("\n", start) + 1;
  const n = text.length;
  while (i < n) {
    const open = text.indexOf("  {", i);
    if (open < 0) break;
    const end = text.indexOf("\n];", i);
    if (end >= 0 && end < open) break;
    const post = {};
    let j = text.indexOf("\n", open) + 1;
    for (;;) {
      const nl = text.indexOf("\n", j);
      const line = text.slice(j, nl < 0 ? n : nl).replace(/\r$/, "");
      const m = line.match(/^\s+([A-Za-z_$][\w$]*):\s*(.*)$/);
      if (!m) { j = nl + 1; if (/^\s*\},?\s*$/.test(line)) break; if (nl < 0) break; continue; }
      if (m[1] === "content" && m[2].startsWith("`")) {
        let k = j + line.indexOf("`") + 1, out = "";
        while (k < n) {
          const c = text[k];
          if (c === "\\") { out += text[k + 1] ?? ""; k += 2; continue; }
          if (c === "`") break;
          out += c; k++;
        }
        post.content = out;
        j = text.indexOf("\n", k) + 1;
        continue;
      }
      try { post[m[1]] = JSON.parse(m[2].replace(/,\s*$/, "")); } catch { /* ignore odd line */ }
      j = nl + 1;
    }
    if (post.id) posts.push(post);
    i = j;
  }
  return posts.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

export async function loadPosts(env, request) {
  const res = await env.ASSETS.fetch(new URL("/js/posts.js", request.url));
  if (!res.ok) return [];
  return parsePosts(await res.text());
}

export const siteOrigin = (env, request) => (env.SITE_URL || new URL(request.url).origin).replace(/\/+$/, "");
export const postPath = (id) => "/article/" + encodeURIComponent(id);
export const absUrl = (origin, path) => (/^https?:/i.test(path) ? path : origin + "/" + String(path).replace(/^\/+/, ""));
export const ogImageOf = (p) => p.ogImage || DEFAULT_OG;

/* Plain text of an article (works for Markdown and for the editor's HTML). */
export function plainText(content) {
  return String(content || "")
    .replace(/<\/(p|h2|h3|li|blockquote|figcaption)>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/[*_`]/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* <head> tags for a page. */
export function headTags({ title, description, url, image, type = "website", extra = "" }) {
  return `
<link rel="canonical" href="${esc(url)}">
<meta property="og:site_name" content="${esc(SITE_NAME)}">
<meta property="og:type" content="${esc(type)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
${extra}`;
}

/* Simple, crawlable list of article links (the page script replaces it with the full cards). */
export function articleListHTML(posts, limit = 0) {
  const list = limit ? posts.slice(0, limit) : posts;
  return `<ul class="seo-list">${list
    .map((p) => `<li><a href="${postPath(p.id)}"><b>${esc(p.title)}</b></a> <span>${esc(p.category || "")} · ${esc(p.date || "")}</span><p>${esc(p.excerpt || "")}</p></li>`)
    .join("")}</ul>`;
}

export const setText = (text) => ({ element(el) { el.setInnerContent(text); } });
export const setAttr = (name, value) => ({ element(el) { el.setAttribute(name, value); } });
export const appendHead = (html) => ({ element(el) { el.append(html, { html: true }); } });
export const setHTML = (html) => ({ element(el) { el.setInnerContent(html, { html: true }); } });

/* ---------- Article body as real HTML for the server-rendered page ----------
 * Readers with JavaScript get the full editor rendering; crawlers, link previews,
 * reader mode and AI tools see this. Headings, lists, quotes, links and pictures are kept. */
const SAFE_URL = /^(https?:|\/|assets\/|#)/i;
function mdInline(t) {
  return esc(t)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, u) => (SAFE_URL.test(u) ? `<img src="${u}" alt="${alt}" loading="lazy">` : ""))
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t2, u) => (SAFE_URL.test(u) ? `<a href="${u}">${t2}</a>` : t2))
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}
function markdownToHTML(src) {
  return String(src || "").trim().split(/\n\s*\n/).map((block) => {
    const one = block.trim(), lines = one.split("\n");
    let m;
    if ((m = one.match(/^@\[video\]\(([^)\s]+)\)$/))) return SAFE_URL.test(m[1]) ? `<p><a href="${esc(m[1])}">Video</a></p>` : "";
    if ((m = one.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/))) return SAFE_URL.test(m[2]) ? `<figure><img src="${esc(m[2])}" alt="${esc(m[1])}" loading="lazy">${m[1] ? `<figcaption>${esc(m[1])}</figcaption>` : ""}</figure>` : "";
    if (/^###\s/.test(one)) return `<h3>${mdInline(one.replace(/^###\s/, ""))}</h3>`;
    if (/^##\s/.test(one)) return `<h2>${mdInline(one.replace(/^##\s/, ""))}</h2>`;
    if (lines.every((l) => /^\s*[-*]\s/.test(l))) return `<ul>${lines.map((l) => `<li>${mdInline(l.replace(/^\s*[-*]\s/, ""))}</li>`).join("")}</ul>`;
    if (lines.every((l) => /^\s*\d+\.\s/.test(l))) return `<ol>${lines.map((l) => `<li>${mdInline(l.replace(/^\s*\d+\.\s/, ""))}</li>`).join("")}</ol>`;
    if (lines.every((l) => /^>\s?/.test(l))) return `<blockquote><p>${lines.map((l) => mdInline(l.replace(/^>\s?/, ""))).join("<br>")}</p></blockquote>`;
    return `<p>${lines.map(mdInline).join(" ")}</p>`;
  }).join("\n");
}
// Editor (HTML) articles: keep only simple, safe tags and attributes
const KEEP_TAGS = new Set(["p", "h2", "h3", "strong", "b", "em", "i", "u", "a", "ul", "ol", "li", "blockquote", "br", "figure", "figcaption", "img", "code"]);
function cleanHTML(html) {
  return String(html || "")
    .replace(/<(script|style|iframe|object|embed|form|template)[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\/?([a-z0-9]+)\b([^>]*)>/gi, (tag, name, attrs) => {
      name = name.toLowerCase();
      if (!KEEP_TAGS.has(name)) return "";
      if (tag.startsWith("</")) return `</${name}>`;
      const get = (a) => { const m = attrs.match(new RegExp(`\b${a}\s*=\s*("([^"]*)"|'([^']*)')`, "i")); return m ? (m[2] ?? m[3]) : ""; };
      if (name === "a") { const h = get("href"); return SAFE_URL.test(h) ? `<a href="${esc(h)}">` : "<a>"; }
      if (name === "img") { const s = get("src"); return SAFE_URL.test(s) ? `<img src="${esc(s)}" alt="${esc(get("alt"))}" loading="lazy">` : ""; }
      return `<${name}>`;
    });
}
export const contentHTML = (p) => (p.format === "html" ? cleanHTML(p.content) : markdownToHTML(p.content));

/* Category names from js/posts.js (const CATEGORIES = [...]) */
export async function loadCategories(env, request) {
  try {
    const res = await env.ASSETS.fetch(new URL("/js/posts.js", request.url));
    const m = (await res.text()).match(/const CATEGORIES = (\[[^\]]*\])/);
    return m ? JSON.parse(m[1]) : [];
  } catch { return []; }
}
