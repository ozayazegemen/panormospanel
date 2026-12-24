// Paylaşım Planlayıcı: panelden çağrılır (oturumlu çalışan)
//   GET  ?islem=hesaplar         → bağlı Instagram işletme hesapları
//   GET  ?islem=istatistik&client=<id>&ay=YYYY-MM[&ig=<hesap>] → müşterinin Instagram istatistikleri (ig: müşterinin ek hesaplarından biri; boşsa birincil)
//   GET  ?islem=ozet&client=<id>&ay=YYYY-MM&adet=6[&ig=<hesap>] → son aylar özeti (grafik, önceki aya göre değişim)
//   GET  ?islem=aktif-saat&client=<id>[&ig=<hesap>] → takipçilerin çevrimiçi olduğu saatler (son 30 gün, Türkiye saati)
//   GET  ?islem=paylasimlar&client=<id>&bas=<ISO> → müşterinin bütün hesaplarında o andan beri paylaşılanlar (en çok 40 gün)
//   GET  ?islem=musteri-hesaplar&client=<id> → müşterinin bağlı hesapları (birincil + ek)
//   GET  ?islem=gorsel&url=<instagram görseli> → görseli base64 döndürür (PDF rapor için)
//   POST { islem: "simdi", id }  → bir paylaşımı beklemeden ilerletir (Şimdi paylaş / Tekrar dene)
//   POST { islem: "icerik-analiz", client, ig? } → yapay zekâ içerik analizini arka planda başlatır, { is } döner
//   GET  ?islem=reklamli&client=<id>[&ig=][&yenile=1] → son 6 ayın paylaşımları, hangilerine reklam verildiği
//   POST { islem: "reklamli-yaz", client, ig?, elle } → elle reklam işaretleri
const crypto = require("crypto");
const { yetkili } = require("../lib/auth.cjs");
const { durumYaz, isImzasi } = require("../lib/yapay-zeka.cjs");
const { reklamListesi } = require("../lib/icerik-analiz.cjs");
const { elleYaz } = require("../lib/reklamli.cjs");
const { calistir, hesaplar, istatistikOnbellekli, aylikOzet, aktifSaatler, paylasimListesi, musteriHesaplari, musterileriOku } = require("../lib/planlayici.cjs");
const { veritabani } = require("../lib/qr-abonelik.cjs");

const YANIT = (statusCode, govde) => ({ statusCode, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, body: JSON.stringify(govde) });

exports.handler = async (event) => {
  const red = await yetkili(event);
  if (red) return red;
  try {
    if (event.httpMethod === "GET") {
      const islem = event.queryStringParameters?.islem;
      if (islem === "hesaplar") return YANIT(200, { hesaplar: await hesaplar() });
      // Rapor PDF'i için Instagram görselini base64 verir (tarayıcı CDN'den doğrudan çizemez)
      if (islem === "gorsel") {
        const u = String(event.queryStringParameters?.url || "");
        let host = ""; try { host = new URL(u).hostname; } catch (e) { return YANIT(400, { error: "Geçersiz adres" }); }
        if (!/^https:/.test(u) || !/(\.cdninstagram\.com|\.fbcdn\.net|\.instagram\.com)$/.test(host)) return YANIT(400, { error: "İzin verilmeyen kaynak" });
        const ctrl = new AbortController(); const zaman = setTimeout(() => ctrl.abort(), 8000);
        const r = await fetch(u, { signal: ctrl.signal }).finally(() => clearTimeout(zaman));
        if (!r.ok) return YANIT(502, { error: "Görsel alınamadı" });
        const tip = r.headers.get("content-type") || "image/jpeg";
        if (!/^image\//.test(tip)) return YANIT(415, { error: "Görsel değil" });
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > 3 * 1024 * 1024) return YANIT(413, { error: "Görsel çok büyük" });
        return YANIT(200, { veri: `data:${tip};base64,${buf.toString("base64")}` });
      }
      if (islem === "musteri-hesaplar") {
        const q = event.queryStringParameters || {};
        if (!/^[0-9a-f-]{36}$/i.test(q.client || "")) return YANIT(400, { error: "Eksik bilgi" });
        const [m] = await musterileriOku(veritabani(), `id=eq.${q.client}`);
        return YANIT(200, { hesaplar: musteriHesaplari(m) });
      }
      if (islem === "reklamli") {
        const q = event.queryStringParameters || {};
        if (!/^[0-9a-f-]{36}$/i.test(q.client || "")) return YANIT(400, { error: "Eksik bilgi" });
        return YANIT(200, await reklamListesi(q.client, q.ig || null, q.yenile === "1"));
      }
      if (islem === "paylasimlar") {
        const q = event.queryStringParameters || {}, bas = new Date(q.bas || "");
        if (!/^[0-9a-f-]{36}$/i.test(q.client || "") || isNaN(bas)) return YANIT(400, { error: "Eksik bilgi" });
        const [m] = await musterileriOku(veritabani(), `id=eq.${q.client}`);
        const liste = musteriHesaplari(m), sinir = new Date(Math.max(bas.getTime(), Date.now() - 40 * 86400e3));
        const hatalar = [];
        const sonuc = await Promise.all(liste.map(h => paylasimListesi(h.id, sinir).then(l => l.map(x => ({ ...x, hesap: h.id })), e => { hatalar.push(`@${h.kullanici || h.id}: ${e.message}`); return []; })));
        return YANIT(200, { bagli: liste.length > 0, paylasimlar: sonuc.flat(), hatalar });
      }
      if (islem === "aktif-saat") {
        const q = event.queryStringParameters || {};
        if (!/^[0-9a-f-]{36}$/i.test(q.client || "")) return YANIT(400, { error: "Eksik bilgi" });
        const [m] = await musterileriOku(veritabani(), `id=eq.${q.client}`);
        const liste = musteriHesaplari(m);
        if (!liste.length) return YANIT(200, { bagli: false });
        const secilen = q.ig ? liste.find(h => h.id === String(q.ig)) : liste[0];
        if (!secilen) return YANIT(400, { error: "Bu Instagram hesabı müşteriye bağlı değil." });
        return YANIT(200, { bagli: true, ...(await aktifSaatler(secilen.id)) });
      }
      if (islem === "istatistik" || islem === "ozet") {
        const q = event.queryStringParameters || {};
        if (!/^[0-9a-f-]{36}$/i.test(q.client || "") || !/^\d{4}-\d{2}$/.test(q.ay || "")) return YANIT(400, { error: "Eksik bilgi" });
        const [m] = await musterileriOku(veritabani(), `id=eq.${q.client}`);
        const liste = musteriHesaplari(m);
        if (!liste.length) return YANIT(200, { bagli: false });
        // İstenen hesap müşteriye bağlı olmalı; verilmediyse birincil
        const secilen = q.ig ? liste.find(h => h.id === String(q.ig)) : liste[0];
        if (!secilen) return YANIT(400, { error: "Bu Instagram hesabı müşteriye bağlı değil." });
        if (islem === "ozet") return YANIT(200, { bagli: true, hesap_id: secilen.id, ...(await aylikOzet(q.client, secilen.id, q.ay, Math.min(12, parseInt(q.adet) || 6), !!secilen.birincil)) });
        return YANIT(200, { bagli: true, hesap_id: secilen.id, ...(await istatistikOnbellekli(q.client, secilen.id, q.ay, q.yenile === "1", !!secilen.birincil)) });
      }
      return YANIT(400, { error: "Bilinmeyen işlem" });
    }
    const g = JSON.parse(event.body || "{}");
    if (g.islem === "simdi" && /^[0-9a-f-]{36}$/i.test(String(g.id || ""))) return YANIT(200, { sonuc: await calistir({ id: g.id }) });
    if (g.islem === "reklamli-yaz") {
      if (!/^[0-9a-f-]{36}$/i.test(String(g.client || ""))) return YANIT(400, { error: "Eksik bilgi" });
      const db = veritabani();
      const [m] = await musterileriOku(db, `id=eq.${g.client}`);
      const liste = musteriHesaplari(m), secilen = g.ig ? liste.find(h => h.id === String(g.ig)) : liste[0];
      if (!secilen) return YANIT(400, { error: "Bu Instagram hesabı müşteriye bağlı değil." });
      return YANIT(200, { elle: await elleYaz(db, g.client, secilen, g.elle) });
    }
    if (g.islem === "icerik-analiz") {
      if (!/^[0-9a-f-]{36}$/i.test(String(g.client || ""))) return YANIT(400, { error: "Eksik bilgi" });
      const is = crypto.randomUUID();
      await durumYaz(is, { durum: "bekliyor", asama: "Sıraya alındı" });
      const kok = (process.env.URL || "https://panormosmedya.com").replace(/\/+$/, "");
      const r = await fetch(`${kok}/.netlify/functions/icerik-analiz-background`, { method: "POST", headers: { "Content-Type": "application/json", "x-is-imza": isImzasi(is) }, body: JSON.stringify({ is, clientId: g.client, igId: g.ig ? String(g.ig) : null }) });
      if (!r.ok) return YANIT(500, { error: `Analiz başlatılamadı (${r.status}).` });
      return YANIT(200, { is });
    }
    return YANIT(400, { error: "Bilinmeyen işlem" });
  } catch (e) {
    return YANIT(500, { error: e.message });
  }
};
