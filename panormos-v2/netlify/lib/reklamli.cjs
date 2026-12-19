// Hangi Instagram paylaşımlarına reklam verildiğini bulur (içerik analizi bunları dışarıda bırakır).
// Kaynaklar: 1) panelden verilen reklamlar 2) jetonun gördüğü reklam hesaplarındaki tüm reklamlar
// 3) paylaşımın kendi reklam kaydı (boost_ads_list) 4) çalışanın elle işareti; elle işaret her zaman üstündür.
// Sonuç ig_istatistik_onbellek tablosunda ay="reklamli" (ek hesapta "reklamli#<hesap>") satırında tutulur.
const { graph } = require("./planlayici.cjs");

const TAZE_MS = 6 * 3600e3;
const anahtarAdi = (hesap) => hesap.birincil ? "reklamli" : `reklamli#${hesap.id}`;
const kisaKod = (u) => (String(u || "").match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|tv)\/([\w-]+)/) || [])[1] || null;

async function satirOku(db, clientId, hesap) {
  const [c] = await db.oku(`ig_istatistik_onbellek?client_id=eq.${clientId}&ay=eq.${encodeURIComponent(anahtarAdi(hesap))}&select=veri`);
  return c?.veri || null;
}
async function satirYaz(db, clientId, hesap, veri, varMi) {
  const satir = { client_id: clientId, ay: anahtarAdi(hesap), veri, guncellendi_at: new Date().toISOString() };
  if (varMi) await db.yaz(`ig_istatistik_onbellek?client_id=eq.${clientId}&ay=eq.${encodeURIComponent(satir.ay)}`, "PATCH", satir);
  else await db.yaz("ig_istatistik_onbellek", "POST", satir);
}

async function tumSayfalar(yol, enCok = 10) {
  const hepsi = [];
  for (let i = 0; i < enCok && yol; i++) {
    const j = await graph(yol);
    hepsi.push(...(j.data || []));
    if (!j.paging?.next) break;
    const n = new URL(j.paging.next); n.searchParams.delete("access_token");
    yol = n.pathname.replace(/^\/v[0-9.]+/, "") + n.search;
  }
  return hepsi;
}

async function otomatikBul(db, clientId, medya) {
  const otomatik = {}, notlar = [];
  const kimlikler = new Map(medya.map(x => [String(x.id), x])), kodlar = new Map(medya.map(x => [kisaKod(x.baglanti), String(x.id)]).filter(x => x[0]));
  const isaretle = (id, kaynak) => { if (id && kimlikler.has(String(id)) && !otomatik[id]) otomatik[id] = kaynak; };
  for (const r of await db.oku(`reklamlar?client_id=eq.${clientId}&ig_medya_id=not.is.null&select=ig_medya_id`).catch(() => [])) isaretle(r.ig_medya_id, "panel");
  // Reklam hesapları
  const varsayilan = "act_" + String(process.env.META_REKLAM_HESABI || "1254854623405886").replace(/^act_/, "");
  let hesaplar = [{ id: varsayilan, name: "Panormos" }];
  try { const l = await tumSayfalar("/me/adaccounts?fields=id,name&limit=100", 3); hesaplar = [...l, ...hesaplar.filter(h => !l.some(x => x.id === h.id))]; }
  catch (e) { notlar.push("Reklam hesapları listelenemedi: " + e.message); }
  await Promise.all(hesaplar.map(async (h) => {
    try {
      const l = await tumSayfalar(`/${h.id}/ads?fields=id,creative{effective_instagram_media_id,source_instagram_media_id,instagram_permalink_url}&limit=100`);
      for (const a of l) { const c = a.creative || {}; isaretle(c.source_instagram_media_id, "hesap"); isaretle(c.effective_instagram_media_id, "hesap"); isaretle(kodlar.get(kisaKod(c.instagram_permalink_url)), "hesap"); }
      notlar.push(`${h.name || h.id}: ${l.length} reklam`);
    } catch (e) { notlar.push(`${h.name || h.id} okunamadı: ${e.message}`); }
  }));
  // Paylaşımın kendi reklam kaydı
  let kayitHatasi = "", hataSayisi = 0;
  const idler = [...kimlikler.keys()].filter(id => !otomatik[id]);
  for (let i = 0; i < idler.length; i += 12) {
    await Promise.all(idler.slice(i, i + 12).map(async (id) => {
      try { const j = await graph(`/${id}?fields=boost_ads_list`); const b = j.boost_ads_list; if ((Array.isArray(b) ? b : b?.data || []).length) isaretle(id, "paylasim"); }
      catch (e) { hataSayisi++; kayitHatasi = e.message; }
    }));
    if (hataSayisi === 12 && i === 0) break; // izin yoksa hepsini denemenin anlamı yok
  }
  if (hataSayisi) notlar.push(`Paylaşım reklam kaydı ${hataSayisi} paylaşımda okunamadı: ${kayitHatasi}`);
  return { otomatik, notlar };
}

async function reklamDurumu(db, clientId, hesap, medya, zorla = false) {
  const eski = await satirOku(db, clientId, hesap).catch(() => null);
  const bakilan = new Set(eski?.bakilan || []);
  if (eski && !zorla && Date.now() - new Date(eski.tarih || 0).getTime() < TAZE_MS && medya.every(x => bakilan.has(String(x.id)))) return eski;
  const { otomatik, notlar } = await otomatikBul(db, clientId, medya);
  // Daha önce bulunan reklam, hesap bu kez okunamadı diye unutulmaz; elle işaretler taramadan hemen önceki en yeni haliyle korunur
  const guncel = await satirOku(db, clientId, hesap).catch(() => eski);
  const veri = { otomatik: { ...(eski?.otomatik || {}), ...otomatik }, elle: guncel?.elle || {}, bakilan: medya.map(x => String(x.id)), notlar, tarih: new Date().toISOString() };
  await satirYaz(db, clientId, hesap, veri, !!guncel);
  return veri;
}

// elle: { "<paylaşım>": true (reklamlı) | false (reklam değil) }
async function elleYaz(db, clientId, hesap, elle) {
  const temiz = Object.fromEntries(Object.entries(elle || {}).filter(([k, v]) => /^\d{5,30}$/.test(k) && typeof v === "boolean").slice(0, 500));
  const eski = await satirOku(db, clientId, hesap);
  const veri = { otomatik: {}, bakilan: [], notlar: [], ...(eski || {}), elle: temiz };
  await satirYaz(db, clientId, hesap, veri, !!eski);
  return temiz;
}

module.exports = { reklamDurumu, elleYaz };
