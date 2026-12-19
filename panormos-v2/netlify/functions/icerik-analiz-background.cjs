// Müşteri içerik analizi (Netlify arka plan işlevi, 15 dakikaya kadar çalışır).
// planlayici.cjs tarafından imzalı çağrılır; durum "planlayici" deposunda ai/<is>/sonuc.json'da tutulur.
const crypto = require("crypto");
const { durumYaz, isImzasi } = require("../lib/yapay-zeka.cjs");
const { analizEt } = require("../lib/icerik-analiz.cjs");

exports.handler = async (event) => {
  let g = {};
  try { g = JSON.parse(event.body || "{}"); } catch (e) { return { statusCode: 400, body: "Geçersiz istek" }; }
  const is = String(g.is || "");
  if (!/^[0-9a-f-]{36}$/i.test(is) || !/^[0-9a-f-]{36}$/i.test(String(g.clientId || ""))) return { statusCode: 400, body: "Geçersiz iş" };
  let beklenen = "";
  try { beklenen = isImzasi(is); } catch (e) { return { statusCode: 500, body: "Sunucu ayarı eksik" }; }
  const a = Buffer.from(String(event.headers?.["x-is-imza"] || "")), b = Buffer.from(beklenen);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { statusCode: 403, body: "İmza geçersiz" };
  try { await analizEt(is, { clientId: g.clientId, igId: g.igId || null }); }
  catch (e) {
    console.error("içerik analizi hatası:", is, e.message);
    try { await durumYaz(is, { durum: "hata", hata: String(e.message || e).slice(0, 500) }); } catch (e2) { /* yazılamadı */ }
  }
  return { statusCode: 200, body: "tamam" };
};
