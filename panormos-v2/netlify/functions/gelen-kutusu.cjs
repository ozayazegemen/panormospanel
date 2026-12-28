// Yorumlar ve Mesajlar sayfası
//   GET  ?islem=yorumlar&client=<id>  → son 30 günün gönderilerindeki yorumlar (oturumlu çalışan)
//   GET  ?islem=mesajlar&client=<id>  → Instagram yazışmaları (yalnız yönetici; kişisel bilgi içerir)
//   POST { islem: "cevapla", client, hesap, yorum, metin } → yoruma cevap (yalnız yönetici)
const { yetkili } = require("../lib/auth.cjs");
const { musteriHesaplari, musterileriOku } = require("../lib/planlayici.cjs");
const { yorumlar, yorumCevapla, mesajlar } = require("../lib/gelen-kutusu.cjs");
const { veritabani } = require("../lib/qr-abonelik.cjs");

const YANIT = (statusCode, govde) => ({ statusCode, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, body: JSON.stringify(govde) });
const UUID = /^[0-9a-f-]{36}$/i;
const hesaplari = async (id) => musteriHesaplari((await musterileriOku(veritabani(), `id=eq.${id}`))[0]);

exports.handler = async (event) => {
  const q = event.queryStringParameters || {}, post = event.httpMethod === "POST";
  const red = await yetkili(event, { yonetici: post || q.islem !== "yorumlar" });
  if (red) return red;
  try {
    if (post) {
      const g = JSON.parse(event.body || "{}"), metin = String(g.metin || "").trim();
      if (g.islem !== "cevapla" || !UUID.test(String(g.client || "")) || !/^\d+$/.test(String(g.yorum || "")) || !metin || metin.length > 2000) return YANIT(400, { error: "Eksik bilgi" });
      const h = (await hesaplari(g.client)).find(x => x.id === String(g.hesap));
      if (!h) return YANIT(400, { error: "Bu Instagram hesabı müşteriye bağlı değil." });
      return YANIT(200, { id: (await yorumCevapla(h, String(g.yorum), metin)).id });
    }
    if (!UUID.test(q.client || "") || !["yorumlar", "mesajlar"].includes(q.islem)) return YANIT(400, { error: "Eksik bilgi" });
    const oku = q.islem === "yorumlar" ? yorumlar : mesajlar;
    const sonuc = await Promise.all((await hesaplari(q.client)).map(h => oku(h).catch(e => ({ hesap: h.id, kullanici: h.kullanici, hatalar: [String(e.message || e)] }))));
    return YANIT(200, { hesaplar: sonuc });
  } catch (e) { return YANIT(500, { error: e.message }); }
};
