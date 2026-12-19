// Her sabah 09:00 (Türkiye): dünün raporu ve bugünün planı (netlify.toml'da zamanlanmış).
// Pazartesi günleri bütün müşterilerin hesap taraması da arka planda başlatılır.
const { gunlukRapor } = require("../lib/rapor.cjs");
const { bugunTr } = require("../lib/qr-abonelik.cjs");
const { isImzasi } = require("../lib/yapay-zeka.cjs");

exports.handler = async () => {
  const isler = [gunlukRapor()];
  if (new Date(bugunTr() + "T12:00:00Z").getUTCDay() === 1) {
    const kok = (process.env.URL || "https://panormosmedya.com").replace(/\/+$/, "");
    isler.push(fetch(`${kok}/.netlify/functions/rapor-background`, { method: "POST", headers: { "Content-Type": "application/json", "x-is-imza": isImzasi("hesap-tarama") }, body: JSON.stringify({ is: "hesap" }) }));
  }
  const [r, t] = await Promise.allSettled(isler);
  if (t?.status === "rejected") console.error("hesap taraması başlatılamadı:", t.reason?.message);
  if (r.status === "rejected") { console.error("günlük rapor hatası:", r.reason?.message); return { statusCode: 500, body: "hata" }; }
  console.log("günlük rapor:", JSON.stringify(r.value.ozet));
  return { statusCode: 200, body: "tamam" };
};
