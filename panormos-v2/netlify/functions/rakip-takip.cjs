// Rakip ajans takibi: her sabah rakip ajansların portföy / referans sayfalarını okur, yeni görünen müşterileri bulur ve
// bölgedeyse (Bandırma ve çevresi) Soğuk Arama listesine "Rakip müşterisi · <ajans>" kaynağıyla ekler (netlify.toml'da zamanlanmış).
// Ayarlar panel_settings'te:
//   rakip_kaynaklari  [{ ajans, url, logo? }]    taranacak sayfalar; müşterilerini yalnızca logo resmiyle gösteren
//                                                sitelerde "logo" resim adresi deseni (ör. "soilpoint-ref-img\\d+")
//   rakip_logolar     { ajans: ["adres", ...] }  o desenle daha önce görülen logolar; yeni logo çıkınca panelde haber verilir
//   rakip_gorulen     ["normalize ad", ...]      daha önce görülen müşteriler (bir daha eklenmez, istenmeyenler de burada)
//   rakip_son_tarama  { tarih, eklenen, belirsiz, kaynaklar }  panelde gösterilen son tarama özeti
// Yalnızca herkese açık sayfalar okunur; kimseye mesaj atılmaz. Müşteri adları yapay zekâyla sayfa metninden ayıklanır.
// Gerekli ortam değişkenleri: SUPABASE_URL, SUPABASE_SERVICE_KEY, ANTHROPIC_API_KEY

const BOLGE = /band[ıi]rma|g[öo]nen|erdek|manyas|biga|susurluk|bal[ıi]kesir|av[şs]a|marmara adas/i;
const GUNLUK_SINIR = 15; // bir sabahta en çok bu kadar yeni işletme eklenir

function ayar() {
  const ADRES = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const ANAHTAR = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!ADRES || !ANAHTAR) throw new Error("Sunucu ayarı eksik (SUPABASE_URL / SUPABASE_SERVICE_KEY).");
  return { ADRES, basliklar: { apikey: ANAHTAR, Authorization: `Bearer ${ANAHTAR}`, "Content-Type": "application/json" } };
}
async function rest(yol, secenek = {}) {
  const { ADRES, basliklar } = ayar();
  const r = await fetch(`${ADRES}/rest/v1/${yol}`, { ...secenek, headers: { ...basliklar, ...(secenek.headers || {}) } });
  if (!r.ok) throw new Error(`Veritabanı (${r.status}): ${(await r.text()).slice(0, 200)}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
async function ayarOku(anahtar, varsayilan) {
  const satir = await rest(`panel_settings?key=eq.${anahtar}&select=value`);
  const v = satir && satir[0] ? satir[0].value : null;
  if (v == null) return varsayilan;
  try { return typeof v === "string" ? JSON.parse(v) : v; } catch (e) { return varsayilan; }
}
async function ayarYaz(anahtar, deger) {
  await rest("panel_settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify([{ key: anahtar, value: JSON.stringify(deger) }]) });
}

// Karşılaştırma için ad: küçük harf, Türkçe harfler sadeleşir, işaretler boşluk olur
const norm = (ad) => String(ad || "").toLocaleLowerCase("tr-TR").replace(/ı/g, "i").normalize("NFKD").replace(/[̀-ͯ]/g, "")
  .replace(/\(.*?\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

// Aynı işletmenin farklı yazılışları ("Serpenship" / "Serpen Ship Agency", "Öncü Nakliyat" / "Öncü Evden Eve Nakliyat"):
// boşluksuz hâli birbirini içeriyorsa ya da kısa olanın bütün kelimeleri uzun olanda geçiyorsa aynı sayılır
function benzerVar(n, kume) {
  if (kume.has(n)) return true;
  const bitisik = n.replace(/ /g, ""), kelime = n.split(" ");
  for (const k of kume) {
    const kb = k.replace(/ /g, "");
    if (Math.min(bitisik.length, kb.length) >= 6 && (kb.includes(bitisik) || bitisik.includes(kb))) return true;
    const kk = k.split(" ");
    const [kisa, uzun] = kelime.length <= kk.length ? [kelime, kk] : [kk, kelime];
    if (kisa.length >= 2 && kisa.every(w => uzun.includes(w))) return true;
  }
  return false;
}

// Sayfanın düz metni + bağlantı adresleri (portföylerde işletme adı çoğu zaman yalnızca adreste geçer: /projeler/ozyurek-vinc/)
async function sayfaMetni(url, logoDeseni) {
  const ctl = new AbortController();
  const zaman = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (compatible; PanormosPanel/1.0)", "Accept-Language": "tr-TR,tr;q=0.9" } });
    if (!r.ok) throw new Error("sayfa açılmadı (" + r.status + ")");
    const html = await r.text();
    const baglantilar = [...new Set([...html.matchAll(/href=["']([^"'#?]+)["']/gi)].map(m => m[1]).filter(h => /\/(proje|projeler|isler|referans|portfolyo|portfolio|calisma|work)/i.test(h)))].slice(0, 300);
    const metin = html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
    const logolar = logoDeseni ? [...new Set((html.replace(/\\\//g, "/").match(/https?:\/\/[^"'\s<>()&]+\.(?:png|jpe?g|webp|gif|svg)/gi) || []).filter(u => new RegExp(logoDeseni, "i").test(u)).map(u => u.replace(/-\d+x\d+(?=\.\w+$)/, "")))] : [];
    return { metin: (metin.slice(0, 24000) + "\n\nSayfadaki proje bağlantıları:\n" + baglantilar.join("\n")).slice(0, 30000), logolar };
  } catch (e) {
    throw new Error(e.name === "AbortError" ? "sayfa yanıt vermedi" : e.message);
  } finally { clearTimeout(zaman); }
}

async function musterileriAyikla(ajans, url, metin) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_METIN_MODEL || "claude-haiku-5-5", max_tokens: 3000,
      system: "Bir reklam / dijital ajansın web sayfasından o ajansın MÜŞTERİSİ olan işletmeleri çıkarırsın. Yalnızca geçerli JSON dizisi döndür, başka hiçbir şey yazma.",
      messages: [{ role: "user", content: `Ajans: ${ajans}\nSayfa: ${url}\n\nAşağıdaki sayfa metninden ve proje bağlantılarından, ajansın iş yaptığı müşteri işletmeleri çıkar.\nKurallar:\n- Ajansın kendisini, hizmet adlarını (web tasarım, SEO vb.), menü öğelerini, blog başlıklarını ALMA.\n- Bağlantıdaki adı okunur yaz (ör. /projeler/ozyurek-vinc/ → "Özyürek Vinç").\n- sehir: yalnızca metinde ya da adda açıkça geçiyorsa (ör. "Bandırma Tente" → "Bandırma"), yoksa "".\n- sektor: kısa, tahmin edebiliyorsan; yoksa "".\nBiçim: [{"ad":"","sektor":"","sehir":""}]\n\n${metin}` }],
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("yapay zekâ: " + (d?.error?.message || r.status));
  const t = (d.content || []).filter(b => b.type === "text").map(b => b.text).join("");
  const bas = t.indexOf("["), son = t.lastIndexOf("]");
  if (bas < 0 || son < bas) return [];
  try { return JSON.parse(t.slice(bas, son + 1)).filter(x => x && String(x.ad || "").trim().length >= 2); } catch (e) { return []; }
}

async function tara() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY tanımlı değil");
  const kaynaklar = await ayarOku("rakip_kaynaklari", []);
  const gorulen = new Set(await ayarOku("rakip_gorulen", []));
  const [leads, clients] = await Promise.all([rest("leads?select=business_name"), rest("clients?select=name")]);
  const logoKaydi = await ayarOku("rakip_logolar", {});
  const bilinen = new Set([...(leads || []).map(l => norm(l.business_name)), ...(clients || []).map(c => norm(c.name))]);

  const ozet = [], eklenecek = [], belirsiz = [];
  for (const k of kaynaklar) {
    try {
      const sayfa = await sayfaMetni(k.url, k.logo);
      let yeniLogo = 0;
      if (k.logo) {
        const eski = new Set(logoKaydi[k.ajans] || []);
        yeniLogo = eski.size ? sayfa.logolar.filter(u => !eski.has(u)).length : 0;   // ilk taramada hepsi "bilinen" sayılır
        logoKaydi[k.ajans] = [...new Set([...eski, ...sayfa.logolar])];
      }
      const liste = await musterileriAyikla(k.ajans, k.url, sayfa.metin);
      let yeni = 0;
      for (const m of liste) {
        const n = norm(m.ad);
        if (!n || benzerVar(n, gorulen)) continue;
        gorulen.add(n); yeni++;
        if (benzerVar(n, bilinen)) continue;                            // zaten listede ya da zaten müşterimiz
        const bolgede = BOLGE.test(`${m.sehir || ""} ${m.ad}`);
        if (!bolgede) { belirsiz.push({ ad: m.ad, ajans: k.ajans, sehir: m.sehir || "" }); continue; }
        eklenecek.push({ m, k });
      }
      ozet.push({ ajans: k.ajans, url: k.url, durum: "tamam", bulunan: liste.length, yeni, ...(yeniLogo ? { yeniLogo } : {}) });
    } catch (e) {
      ozet.push({ ajans: k.ajans, durum: "hata", hata: String(e.message || e).slice(0, 120) });
    }
  }

  const bugun = new Date().toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" });
  const satirlar = eklenecek.slice(0, GUNLUK_SINIR).map(({ m, k }) => ({
    business_name: String(m.ad).slice(0, 200), city: "Balıkesir", district: /band[ıi]rma/i.test(`${m.sehir} ${m.ad}`) ? "Bandırma" : (m.sehir || ""),
    sector: String(m.sektor || "").slice(0, 120), website: "", source: `Rakip müşterisi · ${k.ajans}`, status: "potential", added_by: "Otomatik rakip takibi",
    notes: `${bugun} tarihinde ${k.ajans} sitesinde yeni görüldü. Bugün hâlâ o ajansla çalıştığı bilinmiyor. Teklifi rakibi kötülemeden, Panormos'un katacaklarıyla yapın. Kaynak: ${k.url}`,
  }));
  // Sınırı aşanlar yarın eklensin diye görülenlerden çıkarılır
  eklenecek.slice(GUNLUK_SINIR).forEach(({ m }) => gorulen.delete(norm(m.ad)));
  if (satirlar.length) await rest("leads", { method: "POST", body: JSON.stringify(satirlar) });
  await ayarYaz("rakip_gorulen", [...gorulen].sort());
  await ayarYaz("rakip_logolar", logoKaydi);
  const sonuc = { tarih: new Date().toISOString(), eklenen: satirlar.map(s => ({ ad: s.business_name, kaynak: s.source })), belirsiz: belirsiz.slice(0, 50), kaynaklar: ozet };
  await ayarYaz("rakip_son_tarama", sonuc);
  return sonuc;
}

exports.handler = async () => {
  try {
    const sonuc = await tara();
    console.log("rakip takibi:", JSON.stringify({ eklenen: sonuc.eklenen.length, kaynaklar: sonuc.kaynaklar }));
    return { statusCode: 200, body: JSON.stringify(sonuc) };
  } catch (e) {
    console.error("rakip takibi hatası:", e.message);
    try { await ayarYaz("rakip_son_tarama", { tarih: new Date().toISOString(), hata: e.message, eklenen: [], kaynaklar: [] }); } catch (e2) { /* yazılamazsa da olur */ }
    return { statusCode: 500, body: JSON.stringify({ error: e.message }) };
  }
};
exports.tara = tara;
exports.norm = norm;
exports.benzerVar = benzerVar;
exports.sayfaMetni = sayfaMetni;
