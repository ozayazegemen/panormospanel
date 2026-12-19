import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";

// Dijital kartvizit: panormosmedya.com/k/<adres>
// Basılı kartvizitteki QR kod bu sayfayı açar. QR'ın içinde yalnızca bu adres vardır; fotoğraf, telefon,
// bağlantılar ve "neler yapıyoruz" bölümü panelden (Kartvizit) değiştirilir, basılı kod hiç değişmez.

const telLink = (t) => { const d = String(t || "").replace(/\D/g, "").replace(/^0+/, ""); return d.startsWith("90") ? d : `90${d}`; };
const adresDuzelt = (a) => { const s = String(a || "").trim(); if (!s) return ""; return /^(https?:|mailto:|tel:)/i.test(s) ? s : `https://${s}`; };
const instagramAdresi = (a) => { const s = String(a || "").trim(); if (!s) return ""; return /[/.]/.test(s) ? adresDuzelt(s) : `https://instagram.com/${s.replace(/^@/, "")}`; };
// 05364716012 → 0536 471 60 12 (yalnızca 10/11 haneli Türk numaralarında; diğerleri olduğu gibi)
const telGoster = (t) => { const d = String(t || "").replace(/\D/g, "").replace(/^90(?=\d{10}$)/, "").replace(/^0/, ""); return d.length === 10 ? `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}` : String(t || "").trim(); };
const kisaAdres = (a) => String(a || "").replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
// Ana rengin üstüne okunur yazı rengi
const acikMi = (hex) => { const h = String(hex || "").replace("#", ""); if (h.length !== 6) return false; const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); return (r * 299 + g * 587 + b * 114) / 1000 > 165; };

// Simge: bağlantının adresinden anlaşılır
function turBul(adres) {
  const a = String(adres || "").toLowerCase();
  if (a.startsWith("mailto:")) return "eposta";
  if (a.startsWith("tel:")) return "telefon";
  if (/instagram\.com/.test(a)) return "instagram";
  if (/facebook\.com|fb\.com/.test(a)) return "facebook";
  if (/tiktok\.com/.test(a)) return "tiktok";
  if (/youtube\.com|youtu\.be/.test(a)) return "youtube";
  if (/linkedin\.com/.test(a)) return "linkedin";
  if (/wa\.me|whatsapp\.com/.test(a)) return "whatsapp";
  if (/maps\.|goo\.gl\/maps|maps\.app/.test(a)) return "konum";
  if (/sahibinden\.com|hepsiemlak|emlakjet|zingat/.test(a)) return "ilan";
  return "web";
}
const CIZIM = {
  telefon: <path d="M6.6 3h3l1.5 4-2 1.3a12 12 0 0 0 6.6 6.6l1.3-2 4 1.5v3a2 2 0 0 1-2.2 2A17 17 0 0 1 4.6 5.2 2 2 0 0 1 6.6 3z" />,
  whatsapp: <><path d="M4 20l1.3-4.2A8 8 0 1 1 8.4 19z" /><path d="M9.2 8.6c-.3 2.6 3.2 6 5.9 6l1.1-1.3-2-1.1-.9.8c-.9-.3-2-1.400-2.300-2.300l.8-.9-1.100-2z" /></>,
  eposta: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3.500 7l8.500 6 8.500-6" /></>,
  konum: <><path d="M12 21s7-6.2 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21z" /><circle cx="12" cy="9.500" r="2.500" /></>,
  web: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.600 2.600 2.600 15.400 0 18M12 3c-2.600 2.600-2.600 15.400 0 18" /></>,
  instagram: <><rect x="3.500" y="3.500" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.200" cy="6.800" r=".9" fill="currentColor" stroke="none" /></>,
  facebook: <path d="M14 21v-7h2.600l.4-3H14V9.200c0-.9.300-1.500 1.600-1.500H17V5.100A19 19 0 0 0 14.800 5C12.600 5 11 6.300 11 8.900V11H8.500v3H11v7" />,
  tiktok: <path d="M14 3v11.500a3.500 3.500 0 1 1-3.500-3.500M14 3c.300 2.600 2 4.300 4.500 4.500" />,
  youtube: <><rect x="2.500" y="5.500" width="19" height="13" rx="4" /><path d="M10 9.200v5.600l5-2.800z" fill="currentColor" stroke="none" /></>,
  linkedin: <><rect x="3.500" y="3.500" width="17" height="17" rx="3" /><path d="M8 10.500V16M8 7.800v.1M12 16v-5.500M12 13c0-3.300 4.500-3.300 4.500 0V16" /></>,
  ilan: <><path d="M4 11l8-6.500 8 6.500" /><path d="M6 10v9h12v-9" /><path d="M10 19v-5h4v5" /></>,
  kisi: <><circle cx="12" cy="8.500" r="3.500" /><path d="M5 20c.600-3.600 3.300-5.500 7-5.500s6.400 1.900 7 5.500" /><path d="M19 4v4M17 6h4" /></>,
  ok: <path d="M9 6l6 6-6 6" />,
};
function Simge({ tur, boy = 20 }) {
  return <svg width={boy} height={boy} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{CIZIM[tur] || CIZIM.web}</svg>;
}

// Rehbere kaydet: telefonun kişi kartı dosyası (vCard). E-posta kartvizitte gösterilmez, rehbere de yazılmaz.
function vcard(k) {
  const kacis = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  const parcalar = String(k.ad_soyad || "").trim().split(/\s+/);
  const soyad = parcalar.length > 1 ? parcalar.pop() : "";
  const satirlar = ["BEGIN:VCARD", "VERSION:3.0", `N:${kacis(soyad)};${kacis(parcalar.join(" "))};;;`, `FN:${kacis(k.ad_soyad)}`];
  if (k.firma) satirlar.push(`ORG:${kacis(k.firma)}`);
  if (k.unvan) satirlar.push(`TITLE:${kacis(k.unvan)}`);
  if (k.telefon) satirlar.push(`TEL;TYPE=CELL:+${telLink(k.telefon)}`);
  if (k.web) satirlar.push(`URL:${adresDuzelt(k.web)}`);
  if (k.adres) satirlar.push(`ADR;TYPE=WORK:;;${kacis(k.adres)};;;;`);
  satirlar.push("END:VCARD");
  return satirlar.join("\r\n");
}
function rehbereKaydet(k) {
  const dosya = new Blob([vcard(k)], { type: "text/vcard;charset=utf-8" });
  const adres = URL.createObjectURL(dosya);
  const a = document.createElement("a");
  a.href = adres; a.download = `${String(k.ad_soyad || "kartvizit").replace(/[^\p{L}\p{N}]+/gu, "-")}.vcf`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(adres), 4000);
}

const CSS = `
.kv-sayfa{min-height:100vh;min-height:100dvh;font-family:'Manrope',system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased;display:flex;justify-content:center;padding:0 0 40px}
.kv-sayfa *{box-sizing:border-box}
.kv-ic{width:100%;max-width:480px}
.kv-kapak{aspect-ratio:16/5;background-size:cover;background-position:center;position:relative}
.kv-logo{position:absolute;top:16px;right:16px;height:44px;max-width:150px;object-fit:contain;background:rgba(255,255,255,.94);border-radius:10px;padding:6px 10px}
.kv-ust{padding:0 22px;margin-top:-58px;position:relative;text-align:center}
.kv-foto{width:116px;height:116px;border-radius:50%;object-fit:cover;border:4px solid var(--kv-zemin);background:var(--kv-kart);display:block;margin:0 auto}
.kv-buyuk{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.88);display:flex;align-items:center;justify-content:center;padding:20px;cursor:zoom-out;animation:kvBuyuk .18s ease-out}
.kv-buyuk img{width:min(92vw,560px);height:min(92vw,560px);object-fit:cover;border-radius:50%;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.kv-buyuk button{position:absolute;top:14px;right:14px;width:44px;height:44px;border-radius:50%;border:0;background:rgba(255,255,255,.15);color:#fff;font-size:28px;line-height:1;cursor:pointer}
@keyframes kvBuyuk{from{opacity:0}to{opacity:1}}
.kv-foto-bos{display:flex;align-items:center;justify-content:center;font-size:38px;font-weight:800;color:var(--kv-ana)}
.kv-ad{font-size:25px;font-weight:800;letter-spacing:-.02em;margin:14px 0 4px;color:var(--kv-yazi);line-height:1.15}
.kv-unvan{font-size:14.5px;color:var(--kv-soluk);font-weight:600;line-height:1.4;margin-top:2px}
.kv-firma{display:inline-block;margin-top:9px;padding:5px 13px;border-radius:999px;background:var(--kv-ana-soluk);color:var(--kv-ana-yazi);font-size:12.5px;font-weight:800;letter-spacing:.01em;line-height:1.3;max-width:100%}
.kv-hizli{display:flex;justify-content:center;gap:16px 0;margin:22px auto 4px;flex-wrap:wrap;max-width:400px}
.kv-hizli a{display:flex;flex-direction:column;align-items:center;gap:7px;text-decoration:none;color:var(--kv-yazi);font-size:11.5px;font-weight:700;width:25%;text-align:center;line-height:1.2;white-space:nowrap}
.kv-hizli a .kv-etiket{display:block;max-width:96%;overflow:hidden;text-overflow:ellipsis}
.kv-hizli span.kv-daire{width:52px;height:52px;border-radius:50%;background:var(--kv-kart);border:1px solid var(--kv-cizgi);display:flex;align-items:center;justify-content:center;color:var(--kv-ana-yazi)}
.kv-govde{padding:0 18px}
.kv-kaydet{width:100%;margin-top:18px;border:none;border-radius:14px;padding:15px 16px;font:inherit;font-size:15.5px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:9px;background:var(--kv-ana);color:var(--kv-ana-ustu)}
.kv-baslik{font-size:11.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--kv-soluk);margin:30px 4px 12px;display:flex;align-items:center;gap:10px}
.kv-baslik:after{content:"";flex:1;height:1px;background:var(--kv-cizgi)}
.kv-satir{display:flex;align-items:center;gap:13px;padding:13px 14px;border-radius:14px;background:var(--kv-kart);border:1px solid var(--kv-cizgi);text-decoration:none;color:var(--kv-yazi);margin-bottom:9px}
.kv-satir .kv-kutu{width:40px;height:40px;border-radius:11px;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:var(--kv-ana-soluk);color:var(--kv-ana-yazi)}
.kv-satir b{display:block;font-size:14.5px;font-weight:700;line-height:1.25}
.kv-satir small{display:block;font-size:12px;color:var(--kv-soluk);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kv-satir .kv-metin{flex:1;min-width:0}
.kv-adres b{font-size:13.5px;font-weight:600;line-height:1.45}
.kv-satir .kv-ok{color:var(--kv-soluk);flex-shrink:0}
.kv-hakkinda{font-size:15px;line-height:1.7;text-wrap:pretty;color:var(--kv-yazi);white-space:pre-wrap;padding:0 4px;margin:0}
.kv-isler{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.kv-is{border-radius:14px;overflow:hidden;background:var(--kv-kart);border:1px solid var(--kv-cizgi);text-decoration:none;color:var(--kv-yazi);display:block}
.kv-is img{width:100%;aspect-ratio:4/3;object-fit:cover;display:block}
.kv-is div{padding:10px 12px 12px;font-size:13.5px;font-weight:700;line-height:1.3;text-align:center}
.kv-is.kv-yazi{display:flex;align-items:center;justify-content:center;min-height:56px;transition:transform .12s,border-color .12s}
.kv-is.kv-yazi div{padding:10px 12px}
.kv-is.kv-yazi:active{transform:scale(.98)}
.kv-is.kv-yazi:hover{border-color:var(--kv-ana-yazi)}
.kv-is.kv-tek{grid-column:1/-1}
.kv-is.kv-tek img{aspect-ratio:16/9}
.kv-alt{text-align:center;font-size:11.5px;color:var(--kv-soluk);margin-top:34px}
.kv-alt a{color:inherit;font-weight:700;text-decoration:none}
.kv-geri{display:flex;align-items:center;gap:6px;width:100%;border:0;padding:13px 16px;background:var(--kv-kart);color:var(--kv-yazi);font:inherit;font-size:14px;font-weight:800;cursor:pointer}
.kv-geri svg{transform:rotate(180deg)}
.kv-ekip-ust{padding:0 22px;text-align:center;margin-top:22px}
.kv-ekip-ad{font-size:24px;font-weight:800;letter-spacing:-.02em;color:var(--kv-yazi);line-height:1.2;margin:0}
.kv-ekip-alt{font-size:14px;color:var(--kv-soluk);font-weight:600;margin-top:6px;line-height:1.45}
.kv-ekip{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.kv-kisi{display:flex;flex-direction:column;align-items:center;text-align:center;gap:4px;padding:18px 10px 14px;border-radius:16px;background:var(--kv-kart);border:1px solid var(--kv-cizgi);color:var(--kv-yazi);text-decoration:none;cursor:pointer;font:inherit;transition:transform .12s,border-color .12s}
.kv-kisi:active{transform:scale(.98)}
.kv-kisi:hover{border-color:var(--kv-ana-yazi)}
.kv-kisi img,.kv-kisi .kv-foto-bos{width:88px;height:88px;border-radius:50%;object-fit:cover;margin-bottom:8px;background:var(--kv-ana-soluk)}
.kv-kisi .kv-foto-bos{font-size:28px}
.kv-kisi b{font-size:15px;font-weight:800;line-height:1.25;letter-spacing:-.01em}
.kv-kisi small{font-size:12px;color:var(--kv-soluk);font-weight:600;line-height:1.3}
.kv-kisi .kv-ara{margin-top:8px;font-size:12px;font-weight:800;color:var(--kv-ana-ustu);background:var(--kv-ana);border-radius:999px;padding:6px 12px}
.kv-ekip .kv-kisi.kv-tek{grid-column:1/-1}
.kv-bos{min-height:100vh;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;font-family:'Manrope',system-ui,sans-serif;background:#F6F4EF;color:#1b1b22}
`;

// Kartvizitin görünümü. Panelde canlı önizleme için de kullanılır (onizleme: sayfa yüksekliği zorlanmaz).
export function KartvizitGorunum({ k, onizleme = false, geri = null }) {
  const [buyukFoto, setBuyukFoto] = useState(false); // fotoğrafa dokununca büyük gösterilir
  useEffect(() => { if (!buyukFoto) return; const kapat = (e) => { if (e.key === "Escape") setBuyukFoto(false); }; window.addEventListener("keydown", kapat); return () => window.removeEventListener("keydown", kapat); }, [buyukFoto]);
  const ana = /^#[0-9a-f]{6}$/i.test(k.renk || "") ? k.renk : "#1F2A44";
  const koyu = k.zemin === "koyu";
  const anaAcik = acikMi(ana);
  const degiskenler = {
    "--kv-ana": ana, "--kv-ana-ustu": anaAcik ? "#14141a" : "#ffffff",
    "--kv-zemin": koyu ? "#111116" : "#F6F4EF", "--kv-kart": koyu ? "#1B1B23" : "#ffffff", "--kv-cizgi": koyu ? "#2B2B37" : "#E6E1D8",
    "--kv-yazi": koyu ? "#F4F2EC" : "#17171d", "--kv-soluk": koyu ? "#9B98A8" : "#6E6A75",
    // Simgeler: koyu zeminde koyu ana renk, açık zeminde çok açık ana renk okunmaz; o durumda yazı rengi kullanılır
    "--kv-ana-yazi": (koyu && !anaAcik) || (!koyu && anaAcik) ? (koyu ? "#F4F2EC" : "#17171d") : ana,
    "--kv-ana-soluk": koyu ? "rgba(255,255,255,.07)" : `${ana}14`,
    background: koyu ? "#111116" : "#F6F4EF", ...(onizleme ? { minHeight: 0 } : {}),
  };
  const basHarfler = String(k.ad_soyad || "").trim().split(/\s+/).map(s => s[0]).slice(0, 2).join("").toLocaleUpperCase("tr");
  const hizli = [
    k.telefon && { tur: "telefon", ad: "Ara", adres: `tel:+${telLink(k.telefon)}` },
    (k.whatsapp || k.telefon) && { tur: "whatsapp", ad: "WhatsApp", adres: `https://wa.me/${telLink(k.whatsapp || k.telefon)}` },
    k.web && { tur: "web", ad: "Web sitesi", adres: adresDuzelt(k.web) },
    (k.konum || k.adres) && { tur: "konum", ad: "Konum", adres: k.konum ? adresDuzelt(k.konum) : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(k.adres)}` },
  ].filter(Boolean);
  // Instagram ve eklenen diğer bağlantılar da üstteki simge sırasında gösterilir
  const TUR_AD = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube", linkedin: "LinkedIn", whatsapp: "WhatsApp", konum: "Konum", ilan: "İlanlar", eposta: "E-posta", telefon: "Telefon", web: "Web sitesi" };
  const baglantilar = [
    k.instagram && { tur: "instagram", ad: "Instagram", adres: instagramAdresi(k.instagram) },
    ...(Array.isArray(k.baglantilar) ? k.baglantilar : []).filter(b => b && b.adres && !/^mailto:/i.test(String(b.adres).trim())).map(b => { const adres = adresDuzelt(b.adres), tur = turBul(adres); return { tur, ad: b.baslik || TUR_AD[tur] || kisaAdres(adres), adres }; }),
  ].filter(Boolean);
  const tumSimgeler = [...hizli, ...baglantilar];
  const isler = (Array.isArray(k.isler) ? k.isler : []).filter(i => i && (i.gorsel || i.baslik));

  return <div className="kv-sayfa" style={degiskenler}>
    <style>{CSS}</style>
    <div className="kv-ic">
      {geri && <button type="button" className="kv-geri" onClick={geri}><Simge tur="ok" boy={16} /> Tüm danışmanlar</button>}
      <div className="kv-kapak" style={k.kapak ? { backgroundImage: `url(${k.kapak})` } : { background: `linear-gradient(135deg, ${ana}, ${ana}cc)` }}>
        {k.logo && <img className="kv-logo" src={k.logo} alt={k.firma || ""} />}
      </div>
      {buyukFoto && k.foto && <div className="kv-buyuk" onClick={() => setBuyukFoto(false)} role="dialog" aria-label={k.ad_soyad || "Fotoğraf"}>
        <img src={k.foto} alt={k.ad_soyad || ""} />
        <button type="button" aria-label="Kapat" onClick={() => setBuyukFoto(false)}>×</button>
      </div>}
      <div className="kv-ust">
        {k.foto ? <img className="kv-foto" src={k.foto} alt={k.ad_soyad || ""} onClick={() => setBuyukFoto(true)} style={{ cursor: "zoom-in" }} title="Büyüt" /> : <div className="kv-foto kv-foto-bos">{basHarfler || "?"}</div>}
        <h1 className="kv-ad">{k.ad_soyad || "Ad Soyad"}</h1>
        {k.unvan && <div className="kv-unvan">{k.unvan}</div>}
        {k.firma && <div className="kv-firma">{k.firma}</div>}
        {tumSimgeler.length > 0 && <div className="kv-hizli">{tumSimgeler.map((h, i) => <a key={i} href={h.adres} target={/^(tel|mailto):/.test(h.adres) ? undefined : "_blank"} rel="noreferrer"><span className="kv-daire"><Simge tur={h.tur} boy={23} /></span><span className="kv-etiket">{h.ad}</span></a>)}</div>}
      </div>
      <div className="kv-govde">
        {k.telefon && <button type="button" className="kv-kaydet" onClick={() => rehbereKaydet(k)}><Simge tur="kisi" boy={21} /> Rehbere kaydet</button>}
        {k.telefon && <a className="kv-satir" style={{ marginTop: 12 }} href={`tel:+${telLink(k.telefon)}`}><span className="kv-kutu"><Simge tur="telefon" /></span><span className="kv-metin"><b>{telGoster(k.telefon)}</b><small>Cep telefonu</small></span><span className="kv-ok"><Simge tur="ok" boy={18} /></span></a>}


        {k.hakkinda && <><div className="kv-baslik">Hakkında</div><p className="kv-hakkinda">{k.hakkinda}</p></>}

        {isler.length > 0 && <>
          <div className="kv-baslik">{k.isler_baslik || "Neler yapıyoruz"}</div>
          <div className="kv-isler">{isler.map((is, i) => {
            const tek = isler.length % 2 === 1 && i === 0;
            const sinif = `kv-is${tek ? " kv-tek" : ""}${is.gorsel ? "" : " kv-yazi"}`;
            const ic = <>{is.gorsel && <img src={is.gorsel} alt={is.baslik || ""} loading="lazy" />}{is.baslik && <div>{is.baslik}</div>}</>;
            return is.adres
              ? <a key={i} className={sinif} href={adresDuzelt(is.adres)} target="_blank" rel="noreferrer">{ic}</a>
              : <div key={i} className={sinif}>{ic}</div>;
          })}</div>
        </>}

        {k.adres && <><div className="kv-baslik">Adres</div><a className="kv-satir kv-adres" href={k.konum ? adresDuzelt(k.konum) : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(k.adres)}`} target="_blank" rel="noreferrer"><span className="kv-kutu"><Simge tur="konum" /></span><span className="kv-metin"><b>{k.adres}</b><small>Yol tarifi al</small></span><span className="kv-ok"><Simge tur="ok" boy={18} /></span></a></>}
        <div className="kv-alt">Dijital kartvizit · <a href="https://panormosmedya.com" target="_blank" rel="noreferrer">Panormos Medya</a></div>
      </div>
    </div>
  </div>;
}

export default function Kartvizit({ slug }) {
  const [k, setK] = useState(undefined); // undefined: yükleniyor, null: bulunamadı
  useEffect(() => {
    // Panel html/body'ye taşma kilidi koyuyor (index.html): kartvizit sayfası aşağı kaydırılabilsin
    const html = document.documentElement, body = document.body, root = document.getElementById("root");
    html.style.height = "auto"; html.style.overflow = "auto";
    body.style.height = "auto"; body.style.overflow = "auto"; body.style.position = "static";
    if (root) { root.style.height = "auto"; root.style.overflow = "visible"; }
  }, []);
  useEffect(() => {
    let iptal = false;
    supabase.from("kartvizitler").select("*").eq("slug", slug).eq("aktif", true).maybeSingle().then(({ data }) => {
      if (iptal) return;
      setK(data || null);
      if (data) {
        document.title = [data.ad_soyad, data.firma].filter(Boolean).join(" · ") || "Kartvizit";
        // Okutma sayacı: aynı telefonda günde bir kez sayılır
        try {
          const anahtar = `kv-${slug}`, bugun = new Date().toISOString().slice(0, 10);
          if (localStorage.getItem(anahtar) !== bugun) { localStorage.setItem(anahtar, bugun); supabase.rpc("kartvizit_okundu", { p_slug: slug }).then(() => {}, () => {}); }
        } catch (e) { /* gizli sekmede sayılmaz */ }
      }
    });
    return () => { iptal = true; };
  }, [slug]);

  if (k === undefined) return <div className="kv-bos"><style>{CSS}</style></div>;
  if (k === null) return <div className="kv-bos"><style>{CSS}</style><div><div style={{ fontSize: 21, fontWeight: 800, marginBottom: 8 }}>Kartvizit bulunamadı</div><div style={{ fontSize: 14, opacity: .7 }}>Bu kartvizit yayından kaldırılmış olabilir.</div></div></div>;
  return <KartvizitGorunum k={k} />;
}

// Ofis (ekip) sayfası: panormosmedya.com/ekip/<müşteri kodu>
// Cepli dosya gibi tüm ofisin kullandığı basılı işlerde tek QR bu sayfayı açar: bütün danışmanlar fotoğraflı listelenir,
// birine dokununca o kişinin kartviziti (telefon, WhatsApp, rehbere kaydet ve diğer her şey) açılır.
// Kod, müşteri kimliğinin ilk 8 karakteridir; danışman eklenip çıkarıldıkça sayfa kendiliğinden güncellenir.
const sayfayiAc = () => {
  const html = document.documentElement, body = document.body, root = document.getElementById("root");
  html.style.height = "auto"; html.style.overflow = "auto";
  body.style.height = "auto"; body.style.overflow = "auto"; body.style.position = "static";
  if (root) { root.style.height = "auto"; root.style.overflow = "visible"; }
};
const okundu = (slug) => {
  try {
    const anahtar = `kv-${slug}`, bugun = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem(anahtar) !== bugun) { localStorage.setItem(anahtar, bugun); supabase.rpc("kartvizit_okundu", { p_slug: slug }).then(() => {}, () => {}); }
  } catch (e) { /* gizli sekmede sayılmaz */ }
};

export function EkipSayfasi({ kod }) {
  const [liste, setListe] = useState(undefined);
  const listeden = useRef(false); // kart listeden mi açıldı (geri düğmesi sayfadan çıkarmasın)
  const [secili, setSecili] = useState(() => decodeURIComponent(window.location.hash.slice(1)));
  useEffect(sayfayiAc, []);
  useEffect(() => {
    const degisti = () => { setSecili(decodeURIComponent(window.location.hash.slice(1))); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", degisti);
    return () => window.removeEventListener("hashchange", degisti);
  }, []);
  useEffect(() => {
    let iptal = false;
    supabase.from("kartvizitler").select("*").eq("aktif", true).order("created_at", { ascending: true }).then(({ data }) => {
      if (iptal) return;
      const ekip = (data || []).filter(k => String(k.client_id || "").toLowerCase().startsWith(kod.toLowerCase()));
      setListe(ekip);
      if (ekip.length) {
        const firmalar = ekip.map(k => (k.firma || "").trim()).filter(Boolean).sort((a, b) => b.length - a.length);
        document.title = firmalar[0] ? `${firmalar[0]} · Danışmanlarımız` : "Danışmanlarımız";
      }
    });
    return () => { iptal = true; };
  }, [kod]);
  const kisi = (liste || []).find(k => k.slug === secili);
  useEffect(() => { if (kisi) okundu(kisi.slug); }, [kisi?.slug]);

  if (liste === undefined) return <div className="kv-bos"><style>{CSS}</style></div>;
  if (!liste.length) return <div className="kv-bos"><style>{CSS}</style><div><div style={{ fontSize: 21, fontWeight: 800, marginBottom: 8 }}>Sayfa bulunamadı</div><div style={{ fontSize: 14, opacity: .7 }}>Bu ofis sayfası yayında değil.</div></div></div>;
  if (kisi) return <KartvizitGorunum k={kisi} geri={() => { if (listeden.current) { listeden.current = false; window.history.back(); } else window.location.hash = ""; }} />;

  // Ofis bilgileri: en eksiksiz kartvizitten alınır
  const puan = (k) => ["kapak", "web", "instagram", "adres", "konum", "hakkinda"].filter(a => k[a]).length + (Array.isArray(k.isler) ? k.isler.length : 0);
  const ofis = [...liste].sort((a, b) => puan(b) - puan(a))[0];
  const firma = liste.map(k => (k.firma || "").trim()).filter(Boolean).sort((a, b) => b.length - a.length)[0] || "";
  const ana = /^#[0-9a-f]{6}$/i.test(ofis.renk || "") ? ofis.renk : "#1F2A44";
  const koyu = ofis.zemin === "koyu", anaAcik = acikMi(ana);
  const degiskenler = {
    "--kv-ana": ana, "--kv-ana-ustu": anaAcik ? "#14141a" : "#ffffff",
    "--kv-zemin": koyu ? "#111116" : "#F6F4EF", "--kv-kart": koyu ? "#1B1B23" : "#ffffff", "--kv-cizgi": koyu ? "#2B2B37" : "#E6E1D8",
    "--kv-yazi": koyu ? "#F4F2EC" : "#17171d", "--kv-soluk": koyu ? "#9B98A8" : "#6E6A75",
    "--kv-ana-yazi": (koyu && !anaAcik) || (!koyu && anaAcik) ? (koyu ? "#F4F2EC" : "#17171d") : ana,
    "--kv-ana-soluk": koyu ? "rgba(255,255,255,.07)" : `${ana}14`,
    background: koyu ? "#111116" : "#F6F4EF",
  };
  const konumAdres = ofis.konum ? adresDuzelt(ofis.konum) : ofis.adres ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ofis.adres)}` : "";
  const simgeler = [
    ofis.web && { tur: "web", ad: "Web sitesi", adres: adresDuzelt(ofis.web) },
    konumAdres && { tur: "konum", ad: "Konum", adres: konumAdres },
    ofis.instagram && { tur: "instagram", ad: "Instagram", adres: instagramAdresi(ofis.instagram) },
    ...(Array.isArray(ofis.baglantilar) ? ofis.baglantilar : []).filter(b => b && b.adres && !/^mailto:/i.test(String(b.adres).trim())).map(b => { const adres = adresDuzelt(b.adres); return { tur: turBul(adres), ad: b.baslik || kisaAdres(adres), adres }; }),
  ].filter(Boolean);
  const isler = (Array.isArray(ofis.isler) ? ofis.isler : []).filter(i => i && (i.gorsel || i.baslik));
  const ac = (slug) => { listeden.current = true; window.location.hash = slug; };

  return <div className="kv-sayfa" style={degiskenler}>
    <style>{CSS}</style>
    <div className="kv-ic">
      <div className="kv-kapak" style={ofis.kapak ? { backgroundImage: `url(${ofis.kapak})` } : { background: `linear-gradient(135deg, ${ana}, ${ana}cc)` }}>
        {ofis.logo && <img className="kv-logo" src={ofis.logo} alt={firma} />}
      </div>
      <div className="kv-ekip-ust">
        <h1 className="kv-ekip-ad">{firma || "Danışmanlarımız"}</h1>
        <div className="kv-ekip-alt">Danışmanımıza dokunun; telefonu, WhatsApp'ı ve tüm bilgileri açılsın.</div>
        {simgeler.length > 0 && <div className="kv-hizli">{simgeler.map((h, i) => <a key={i} href={h.adres} target="_blank" rel="noreferrer"><span className="kv-daire"><Simge tur={h.tur} boy={23} /></span><span className="kv-etiket">{h.ad}</span></a>)}</div>}
      </div>
      <div className="kv-govde">
        <div className="kv-baslik">Danışmanlarımız</div>
        <div className="kv-ekip">{liste.map((k, i) => {
          const bas = String(k.ad_soyad || "").trim().split(/\s+/).map(x => x[0]).slice(0, 2).join("").toLocaleUpperCase("tr");
          return <button key={k.id} type="button" className={`kv-kisi${liste.length % 2 === 1 && i === liste.length - 1 ? " kv-tek" : ""}`} onClick={() => ac(k.slug)}>
            {k.foto ? <img src={k.foto} alt={k.ad_soyad || ""} loading="lazy" /> : <span className="kv-foto-bos">{bas || "?"}</span>}
            <b>{k.ad_soyad}</b>
            {k.unvan && <small>{k.unvan.trim()}</small>}
            <span className="kv-ara">Bilgileri gör</span>
          </button>;
        })}</div>

        {isler.length > 0 && <>
          <div className="kv-baslik">{ofis.isler_baslik || "Neler yapıyoruz"}</div>
          <div className="kv-isler">{isler.map((is, i) => {
            const tek = isler.length % 2 === 1 && i === 0;
            const sinif = `kv-is${tek ? " kv-tek" : ""}${is.gorsel ? "" : " kv-yazi"}`;
            const ic = <>{is.gorsel && <img src={is.gorsel} alt={is.baslik || ""} loading="lazy" />}{is.baslik && <div>{is.baslik}</div>}</>;
            return is.adres ? <a key={i} className={sinif} href={adresDuzelt(is.adres)} target="_blank" rel="noreferrer">{ic}</a> : <div key={i} className={sinif}>{ic}</div>;
          })}</div>
        </>}

        {ofis.adres && <><div className="kv-baslik">Adres</div><a className="kv-satir kv-adres" href={konumAdres} target="_blank" rel="noreferrer"><span className="kv-kutu"><Simge tur="konum" /></span><span className="kv-metin"><b>{ofis.adres}</b><small>Yol tarifi al</small></span><span className="kv-ok"><Simge tur="ok" boy={18} /></span></a></>}
        <div className="kv-alt">Dijital kartvizit · <a href="https://panormosmedya.com" target="_blank" rel="noreferrer">Panormos Medya</a></div>
      </div>
    </div>
  </div>;
}
