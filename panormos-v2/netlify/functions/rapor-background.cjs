// Raporları arka planda hazırlar (15 dakikaya kadar). { is: "gunluk" | "hesap" }
// Zamanlı işten imzayla, panelden yönetici oturumuyla çağrılır.
const crypto = require("crypto");
const { yetkili } = require("../lib/auth.cjs");
const { isImzasi } = require("../lib/yapay-zeka.cjs");
const { gunlukRapor, hepsiniTara } = require("../lib/rapor.cjs");

exports.handler = async (event) => {
  let g = {};
  try { g = JSON.parse(event.body || "{}"); } catch (e) { return { statusCode: 400, body: "Geçersiz istek" }; }
  const a = Buffer.from(String(event.headers?.["x-is-imza"] || "")), b = Buffer.from(isImzasi("hesap-tarama"));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) { const red = await yetkili(event, { yonetici: true }); if (red) return red; }
  if (g.is === "gunluk") await gunlukRapor();
  else if (g.is === "hesap") console.log("hesap taraması:", JSON.stringify(await hepsiniTara()));
  return { statusCode: 200, body: "tamam" };
};
