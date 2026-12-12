// Soğuk Arama: işletmenin web sitesindeki bağlantıdan Instagram kullanıcı adını bulur.
//   POST { site: "https://..." } → { bulunanInstagram: "kullaniciadi" | "" }
const dns = require("dns").promises;
const net = require("net");
const { yetkili } = require("../lib/auth.cjs");

const YANIT = (statusCode, govde) => ({ statusCode, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, body: JSON.stringify(govde) });
function ozelIp(ip) {
  if (net.isIPv6(ip)) { const a = ip.toLowerCase(); const m = a.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); return m ? ozelIp(m[1]) : !/^[23]/.test(a); }
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}
// Yalnızca herkese açık web adresleri okunur; her yönlendirme de aynı denetimden geçer
async function siteAc(adres, sinyal) {
  let url = new URL(/^https?:\/\//i.test(adres) ? adres : "https://" + adres);
  for (let i = 0; i < 4; i++) {
    if (!/^https?:$/.test(url.protocol) || (url.port && !["80", "443"].includes(url.port)) || net.isIP(url.hostname.replace(/[[\]]/g, ""))) throw new Error("Geçersiz site adresi");
    const ipler = await dns.lookup(url.hostname, { all: true });
    if (!ipler.length || ipler.some(x => ozelIp(x.address))) throw new Error("Geçersiz site adresi");
    const r = await fetch(url, { redirect: "manual", signal: sinyal, headers: { "User-Agent": "Mozilla/5.0 (compatible; SiteOkuyucu/1.0)", Accept: "text/html" } });
    const yeni = r.status >= 300 && r.status < 400 && r.headers.get("location");
    if (yeni) { url = new URL(yeni, url); continue; }
    if (!r.ok || !/html/i.test(r.headers.get("content-type") || "")) throw new Error("Site okunamadı");
    let html = ""; const coz = new TextDecoder();
    for await (const parca of r.body) { html += coz.decode(parca, { stream: true }); if (html.length > 4000000) break; }
    return html;
  }
  throw new Error("Site okunamadı");
}
async function siteOku(adres) {
  const ctl = new AbortController(); const z = setTimeout(() => ctl.abort(), 4000);
  try {
    const html = await siteAc(adres, ctl.signal);
    const sade = html.replace(/<(script|style|noscript|svg|title)\b[\s\S]*?(<\/\1>|$)/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
    // Önce sayfadaki gerçek bağlantılara, yoksa kodun içindeki tam adreslere bakılır
    const igBul = (h) => [...h.matchAll(/\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]{3,30})(?=["'?/\\#\s<&])/gi)].map(m => m[1]).find(a => !/^(p|reel|reels|stories|explore|accounts|embed\.js|developer|about|share|wix)$/i.test(a)) || "";
    const ig = igBul(sade) || igBul(html);
    return ig;
  } finally { clearTimeout(z); }
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return YANIT(405, { error: "POST bekleniyor" });
  const red = await yetkili(event);
  if (red) return red;
  let g = {};
  try { g = JSON.parse(event.body || "{}"); } catch (e) { return YANIT(400, { error: "Geçersiz istek" }); }
  const site = String(g.site || "").trim().slice(0, 300);
  return YANIT(200, { bulunanInstagram: site ? await siteOku(site).catch(() => "") : "" });
};
