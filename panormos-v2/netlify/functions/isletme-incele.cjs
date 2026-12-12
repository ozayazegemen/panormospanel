// Soğuk Arama → işletmeye özel mesaj: yazmadan önce işletmenin herkese açık bilgilerini okur.
//   POST { instagram?: "kullaniciadi", site?: "https://..." }
//   → { instagram: { kullanici, ad, biyografi, takipci, gonderi, paylasimlar: [{ tur, tarih, metin }] } | null, igHata, site: { baslik, metin } | null, bulunanInstagram }
// Instagram: Graph API "business_discovery" (yalnız işletme/içerik üretici hesaplarının herkese açık bilgileri; yalnızca okur,
// karşı tarafa bildirim gitmez). Site: ana sayfanın metni; Instagram adresi verilmediyse sitedeki bağlantıdan bulunur.
const dns = require("dns").promises;
const net = require("net");
const { yetkili } = require("../lib/auth.cjs");
const { veritabani } = require("../lib/qr-abonelik.cjs");
const { graph } = require("../lib/planlayici.cjs");

const YANIT = (statusCode, govde) => ({ statusCode, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, body: JSON.stringify(govde) });
const sinirla = (is, ms, mesaj) => { let z; return Promise.race([is, new Promise((_, hata) => { z = setTimeout(() => hata(new Error(mesaj)), ms); })]).finally(() => clearTimeout(z)); };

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
const HARF = { ccedil: "ç", Ccedil: "Ç", ouml: "ö", Ouml: "Ö", uuml: "ü", Uuml: "Ü", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', hellip: "...", ndash: "-", mdash: "-", acirc: "â", icirc: "î", lt: " ", gt: " " };
const coz = (t) => t.replace(/&([A-Za-z]+);/g, (tam, ad) => HARF[ad] ?? tam).replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(+n); } catch (e) { return " "; } });
async function siteOku(adres) {
  const ctl = new AbortController(); const z = setTimeout(() => ctl.abort(), 4000);
  try {
    const html = await siteAc(adres, ctl.signal);
    const sade = html.replace(/<(script|style|noscript|svg|title)\b[\s\S]*?(<\/\1>|$)/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
    // Önce sayfadaki gerçek bağlantılara, yoksa kodun içindeki tam adreslere bakılır
    const igBul = (h) => [...h.matchAll(/\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]{3,30})(?=["'?/\\#\s<&])/gi)].map(m => m[1]).find(a => !/^(p|reel|reels|stories|explore|accounts|embed\.js|developer|about|share|wix)$/i.test(a)) || "";
    const ig = igBul(sade) || igBul(html);
    const baslik = coz((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "").replace(/\s+/g, " ").trim().slice(0, 200);
    const aciklama = coz((html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)/i) || [])[1] || "").trim().slice(0, 400);
    const metin = coz(sade.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 1800);
    // Yazısı neredeyse olmayan site (yalnız başlık, görsel ya da sonradan yüklenen içerik) "okundu" sayılmaz; yoksa mesaj uydurma ayrıntıyla yazılır
    const yazi = [aciklama, metin].filter(Boolean).join(" · ");
    return { ig, site: yazi.length >= 120 ? { baslik, metin: yazi } : null };
  } finally { clearTimeout(z); }
}

async function instagramOku(ad) {
  const db = veritabani();
  let [biz] = await db.oku("clients?ig_kullanici_adi=ilike.panormosmedya&ig_user_id=not.is.null&select=ig_user_id&limit=1");
  if (!biz) [biz] = await db.oku("clients?ig_user_id=not.is.null&deleted_at=is.null&select=ig_user_id&limit=1");
  if (!biz) throw new Error("Bağlı Instagram hesabı yok");
  const alan = `business_discovery.username(${ad}){username,name,biography,followers_count,media_count,media.limit(8){caption,media_type,media_product_type,timestamp}}`;
  const b = (await graph(`/${biz.ig_user_id}?fields=${encodeURIComponent(alan)}`)).business_discovery;
  if (!b) throw new Error("Hesap bulunamadı");
  return {
    kullanici: b.username, ad: b.name || "", biyografi: (b.biography || "").slice(0, 500), takipci: b.followers_count ?? null, gonderi: b.media_count ?? null,
    paylasimlar: (b.media?.data || []).map(m => ({ tur: m.media_product_type === "REELS" ? "Reels" : m.media_type === "CAROUSEL_ALBUM" ? "Kaydırmalı" : m.media_type === "VIDEO" ? "Video" : "Fotoğraf", tarih: String(m.timestamp || "").slice(0, 10), metin: (m.caption || "").replace(/\s+/g, " ").slice(0, 220) })),
  };
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return YANIT(405, { error: "POST bekleniyor" });
  const red = await yetkili(event);
  if (red) return red;
  let g = {};
  try { g = JSON.parse(event.body || "{}"); } catch (e) { return YANIT(400, { error: "Geçersiz istek" }); }
  let ad = String(g.instagram || "").trim().replace(/^@/, "");
  if (ad && !/^[A-Za-z0-9._]{2,30}$/.test(ad)) ad = "";
  const site = String(g.site || "").trim().slice(0, 300);
  const ig = (a) => sinirla(instagramOku(a), 4500, "Instagram zamanında yanıt vermedi").then(v => ({ v }), e => ({ h: String(e.message || e).slice(0, 200) }));
  const siteIsi = site && !/instagram\.com|facebook\.com|wa\.me/i.test(site) ? siteOku(site).catch(() => null) : Promise.resolve(null);
  const [s, ilk] = await Promise.all([siteIsi, ad ? ig(ad) : null]);
  const bulunan = !ad && s?.ig ? s.ig : "";
  const sonuc = ilk || (bulunan ? await ig(bulunan) : null);
  return YANIT(200, { instagram: sonuc?.v || null, igHata: sonuc?.h || "", site: s?.site || null, bulunanInstagram: bulunan });
};
