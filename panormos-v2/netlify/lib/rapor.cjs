// Yapay zekâ ekibinin raporları (yapay zekâ ücreti yoktur, bütün sayılar buradan hesaplanır):
// 1) gunlukRapor: dünün sonuçları + bugünün departman departman planı + 7 günlük çekim takvimi ve uygun fikirler
// 2) hesapTara: müşterinin son 90 günündeki sorunlar (seyrek paylaşım, zayıf tür, takipçi kaybı, anlaşma eksiği...)
// Sonuçlar ekip_raporlari tablosuna yazılır; panelde Raporlar sayfasında yönetici görür.
const { veritabani, bugunTr, gunEkle } = require("./qr-abonelik.cjs");
const { graph, musteriHesaplari, istatistikOnbellekli } = require("./planlayici.cjs");

const TUR_AD = { reels: "Reels", carousel: "Kaydırmalı", post: "Post", story: "Hikâye", video: "Video" };
const trGun = (z) => new Date(new Date(z).getTime() + 3 * 3600e3).toISOString().slice(0, 10);
const trSaat = (z) => new Date(new Date(z).getTime() + 3 * 3600e3).toISOString().slice(11, 16);
const gunBasi = (g) => new Date(`${g}T00:00:00+03:00`).toISOString();
const gunFarki = (a, b) => Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 86400000);
const ortanca = (l) => { const s = l.filter(Number.isFinite).sort((a, b) => a - b); if (!s.length) return null; const o = s.length >> 1; return s.length % 2 ? s[o] : (s[o - 1] + s[o]) / 2; };
const topla = (l, k) => l.reduce((s, x) => s + (Number(x[k]) || 0), 0);
const sureli = (soz, ms) => { let t; return Promise.race([soz, new Promise((_, r) => { t = setTimeout(() => r(new Error("Instagram zamanında yanıt vermedi")), ms); })]).finally(() => clearTimeout(t)); };
// Bir sorgu bozulursa raporun kalanı yine çıksın; hangi bölümün eksik olduğu rapora yazılır
const okuyucu = (db, eksik) => async (ad, yol) => { try { return await db.oku(yol); } catch (e) { eksik.push(ad); console.error("rapor okuma:", ad, e.message); return []; } };

// Müşterinin içinde bulunulan anlaşma dönemi (App.jsx clientCycle ile aynı kural)
function donem(m, bugun) {
  const [y, a] = bugun.split("-").map(Number), anlasma = String(m.agreement_date || "").slice(0, 10);
  const gun = /^\d{4}-\d{2}-\d{2}$/.test(anlasma) ? Number(anlasma.slice(8, 10)) : 1;
  const basla = (k) => new Date(Date.UTC(y, a - 1 + k, Math.min(gun, new Date(Date.UTC(y, a + k, 0)).getUTCDate()))).toISOString().slice(0, 10);
  const k = basla(0) <= bugun ? 0 : -1, bas = basla(k);
  if (gun > 1 && bas < anlasma) return null;
  return { bas, son: gunEkle(basla(k + 1), -1) };
}
// Anlaşmadaki Instagram adetleri: { post, reels, carousel, story }
function anlasma(m) {
  const q = m.quota_detail && typeof m.quota_detail === "object" ? m.quota_detail : {};
  const ig = q.ig || q.instagram || {};
  return Object.fromEntries(Object.entries(ig).map(([t, n]) => [t, parseInt(n) || 0]).filter(([, n]) => n > 0));
}

// Sosyal medya müşterisi: Instagram'ı bağlı ya da anlaşma adedi olan. EmlakPanelim'in yazılım müşterileri rapora girmez.
const ajansMusterisi = (m) => musteriHesaplari(m).length > 0 || Object.keys(anlasma(m)).length > 0;
const medyaTuru = (x) => x.media_product_type === "REELS" ? "reels" : x.media_type === "CAROUSEL_ALBUM" ? "carousel" : "post";

// Hesabın dünkü paylaşımları ve sayıları; `say` verilirse dönem başından beri hesapta görünen bütün paylaşımlar türüne göre sayılır
async function dunkuler(hesap, dun, donemBasi, say) {
  const j = await graph(`/${hesap.id}/media?fields=id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count&limit=100`);
  if (donemBasi) for (const x of j.data || []) if (trGun(x.timestamp) >= donemBasi) say[medyaTuru(x)] = (say[medyaTuru(x)] || 0) + 1;
  const l = (j.data || []).filter(x => trGun(x.timestamp) === dun);
  return Promise.all(l.map(async x => {
    const o = {};
    try { const i = await graph(`/${x.id}/insights?metric=views,reach,saved,shares`); (i.data || []).forEach(d => { o[d.name] = d.values?.[0]?.value ?? 0; }); } catch (e) { /* sayı gelmeyebilir */ }
    return { tur: TUR_AD[medyaTuru(x)], saat: trSaat(x.timestamp), aciklama: [...(x.caption || "").replace(/\s+/g, " ")].slice(0, 90).join(""), baglanti: x.permalink, izlenme: o.views ?? null, erisim: o.reach ?? null, begeni: x.like_count || 0, yorum: x.comments_count || 0, kaydetme: o.saved ?? null, gonderme: o.shares ?? null };
  }));
}

async function gunlukRapor({ bugun = bugunTr() } = {}) {
  const db = veritabani(), eksik = [], oku = okuyucu(db, eksik);
  const dun = gunEkle(bugun, -1), yarin = gunEkle(bugun, 1), hafta = gunEkle(bugun, 7);
  const [tumMusteriler, ekip, cekimler, planlar, yayinlanan, takipci, fikirler, gorusmeler, notlar, isler, afisler, haklar] = await Promise.all([
    oku("müşteriler", "clients?deleted_at=is.null&select=*&order=name"),
    oku("çalışanlar", "staff?deleted_at=is.null&select=id,name"),
    oku("çekimler", `shoots?shoot_date=gte.${dun}&shoot_date=lte.${hafta}&select=*&order=shoot_date,shoot_time`),
    oku("planlı paylaşımlar", `planli_paylasimlar?zaman=gte.${encodeURIComponent(gunBasi(dun))}&zaman=lt.${encodeURIComponent(gunBasi(gunEkle(hafta, 1)))}&select=id,client_id,icerik_turu,zaman,durum,hata,aciklama&order=zaman`),
    oku("planlayıcı sonuçları", `planli_paylasimlar?durum=eq.paylasildi&paylasildi_at=gte.${encodeURIComponent(gunBasi(dun))}&paylasildi_at=lt.${encodeURIComponent(gunBasi(bugun))}&select=id,client_id,icerik_turu`),
    oku("takipçi arşivi", `ig_takipci_gunluk?gun=gte.${gunEkle(dun, -8)}&gun=lte.${dun}&takipci=not.is.null&select=client_id,gun,takipci&order=gun`),
    oku("fikirler", "ideas?deleted_at=is.null&status=eq.planned&select=id,title,client_name,category&order=created_at.desc"),
    oku("görüşmeler", `gorusmeler?durum=eq.bekliyor&randevu_zamani=gte.${encodeURIComponent(gunBasi(bugun))}&randevu_zamani=lt.${encodeURIComponent(gunBasi(yarin))}&select=firma_adi,randevu_zamani,yetkili&order=randevu_zamani`),
    oku("notlar", `notlar?yapildi=eq.false&zaman=lt.${encodeURIComponent(gunBasi(yarin))}&select=metin,atananlar,olusturan_id,client_id,zaman&order=zaman`),
    oku("onay işleri", "ekip_isleri?durum=in.(bekliyor,onay,revize)&select=departman,baslik,durum,acil"),
    oku("afiş istekleri", "afis_istekleri?durum=in.(bekliyor,hazirlaniyor,onayda,revize)&select=baslik,client_id,durum,teslim,is_turu"),
    oku("paylaşım hakları", `publishes?published_at=gte.${encodeURIComponent(gunBasi(gunEkle(bugun, -45)))}&select=client_id,platform,content_type,quantity,published_at`),
  ]);
  const musteriler = tumMusteriler.filter(ajansMusterisi), hesaptaki = {};
  const ad = (id) => tumMusteriler.find(m => m.id === id)?.name || "Müşteri silinmiş", kisi = (id) => ekip.find(s => s.id === id)?.name || null;
  const cekimAktif = cekimler.filter(c => c.status !== "cancelled");
  const cekimYaz = (c) => ({ gun: c.shoot_date, saat: (c.shoot_time || "").slice(0, 5), musteri: ad(c.client_id), is: c.title || "", yer: c.location || "", kisi: kisi(c.assigned_to), not: c.note || "", bitti: c.status === "done" });

  // Dün: bağlı bütün hesaplar aynı anda sorulur; yanıt vermeyen hesap raporu durdurmaz
  const dunku = await Promise.all(musteriler.map(async m => {
    const hesaplar = musteriHesaplari(m);
    const t = takipci.filter(x => x.client_id === m.id), son = t.find(x => x.gun === dun), onceki = [...t].reverse().find(x => x.gun < dun), haftaOnce = t[0];
    const r = { id: m.id, musteri: m.name, bagli: hesaplar.length > 0, takipci: son?.takipci ?? null, takipciFark: son && onceki && gunFarki(onceki.gun, dun) === 1 ? son.takipci - onceki.takipci : null, takipciHafta: son && haftaOnce && haftaOnce.gun < dun ? { fark: son.takipci - haftaOnce.takipci, gun: gunFarki(haftaOnce.gun, dun) } : null, paylasimlar: [], hikaye: yayinlanan.filter(p => p.client_id === m.id && p.icerik_turu === "story").length, hatalar: [] };
    const say = hesaptaki[m.id] = {}, donemBasi = donem(m, bugun)?.bas;
    const sonuc = await Promise.all(hesaplar.map(h => sureli(dunkuler(h, dun, donemBasi, say), 17000).then(l => l.map(x => hesaplar.length > 1 ? { ...x, hesap: h.kullanici } : x)).catch(e => { r.hatalar.push(`${h.kullanici ? "@" + h.kullanici : "Hesap"} okunamadı: ${e.message}`); return []; })));
    r.paylasimlar = sonuc.flat().sort((a, b) => a.saat < b.saat ? -1 : 1);
    return r;
  }));
  const yapilamayan = planlar.filter(p => p.durum === "hata").map(p => ({ musteri: ad(p.client_id), tur: TUR_AD[p.icerik_turu] || p.icerik_turu, zaman: `${trGun(p.zaman)} ${trSaat(p.zaman)}`, hata: p.hata || "" }));

  // Bugün
  const bugunCekim = cekimAktif.filter(c => c.shoot_date === bugun).map(cekimYaz);
  const bugunPlan = planlar.filter(p => trGun(p.zaman) === bugun && ["bekliyor", "hazirlaniyor", "paylasildi"].includes(p.durum)).map(p => ({ musteri: ad(p.client_id), tur: TUR_AD[p.icerik_turu] || p.icerik_turu, saat: trSaat(p.zaman), aciklama: [...(p.aciklama || "").replace(/\s+/g, " ")].slice(0, 80).join("") }));
  // Önümüzdeki çekimler: aynı müşterinin bekleyen fikirleri sırayla dağıtılır, aynı fikir iki çekime yazılmaz
  const kullanilan = new Set();
  const cekimTakvimi = cekimAktif.filter(c => c.shoot_date >= bugun && c.status !== "done").map(c => {
    const oneri = fikirler.filter(f => f.client_name === ad(c.client_id) && !kullanilan.has(f.id)).slice(0, 3);
    oneri.forEach(f => kullanilan.add(f.id));
    return { ...cekimYaz(c), fikirler: oneri.map(f => ({ baslik: f.title, tur: f.category || "" })) };
  });

  // Müdürün dağıtımı: yalnızca verideki gerçek açıklardan iş çıkar
  const dagitim = {}, ver = (dep, calisan, is, acil = false) => (dagitim[dep] = dagitim[dep] || []).push({ calisan, is, acil });
  for (const p of yapilamayan) ver("Sosyal medya", "Sosyal medya uzmanı", `${p.musteri}: ${p.zaman} ${p.tur} paylaşılamadı, yeniden planlanmalı`, true);
  const durumlar = [];
  for (const m of musteriler) {
    const k = anlasma(m), d = donem(m, bugun);
    const gelecek = planlar.filter(p => p.client_id === m.id && p.durum === "bekliyor" && trGun(p.zaman) >= bugun);
    if (Object.keys(k).length && d) {
      const yapilan = haklar.filter(h => h.client_id === m.id && /^(ig|instagram)$/i.test(h.platform || "") && trGun(h.published_at) >= d.bas);
      const kalan = Object.entries(k).map(([tur, n]) => { 
        // Instagram'dan elle yapılan paylaşım panelde yoktur; hangisi büyükse o sayılır. Hikâyeler yalnızca panelden sayılabilir.
        const y = Math.max(topla(yapilan.filter(h => h.content_type === tur), "quantity"), hesaptaki[m.id]?.[tur] || 0); return { tur: TUR_AD[tur] || tur, anlasma: n, yapilan: y, planli: gelecek.filter(p => p.icerik_turu === tur && trGun(p.zaman) <= d.son).length, kalan: Math.max(0, n - y) }; });
      const gun = gunFarki(bugun, d.son) + 1;
      durumlar.push({ musteri: m.name, donem: d, kalanGun: gun, kalemler: kalan });
      const acik = kalan.filter(x => x.kalan - x.planli > 0);
      if (acik.length && gun <= 10) ver("Sosyal medya", "Sosyal medya uzmanı", `${m.name}: dönem ${gun} gün sonra bitiyor, plansız kalan ${acik.map(x => `${x.kalan - x.planli} ${x.tur.toLocaleLowerCase("tr-TR")}`).join(", ")}`, gun <= 3);
      if (!gelecek.some(p => trGun(p.zaman) <= gunEkle(bugun, 3))) ver("Strateji ve içerik", "Strateji uzmanı", `${m.name}: önümüzdeki 3 güne planlı paylaşım yok`);
    }
    const bitis = String(m.contract_end || "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(bitis)) { const g = gunFarki(bugun, bitis); if (g <= 30 && g >= -120) ver("Müşteri ilişkileri", "Müşteri temsilcisi", g < 0 ? `${m.name}: sözleşme ${-g} gün önce bitmiş görünüyor` : `${m.name}: sözleşme ${g} gün sonra bitiyor`, g >= 0 && g <= 14); }
  }
  for (const r of dunku) if (r.takipciHafta && r.takipciHafta.fark < 0) ver("Dijital reklam", "Reklam uzmanı", `${r.musteri}: son ${r.takipciHafta.gun} günde ${-r.takipciHafta.fark} takipçi azaldı, nedenine bakılmalı`);
  for (const c of cekimTakvimi) {
    if (c.gun <= yarin) ver("Çekim ve video", "Prodüksiyon sorumlusu", `${c.gun === bugun ? "Bugün" : "Yarın"} ${c.saat} ${c.musteri}: ${c.is}${c.kisi ? ` (${c.kisi})` : ", kimin gideceği yazılmamış"}`, !c.kisi);
    if (!c.fikirler.length && !c.not.trim()) ver("Strateji ve içerik", "Strateji uzmanı", `${c.musteri}: ${c.gun} çekimi için içerik yok, fikir hazırlanmalı`, c.gun <= yarin);
  }
  for (const a of afisler) if (a.durum !== "onayda") ver("Tasarım", "Grafik ve hareketli grafik tasarımcısı", `${a.client_id ? ad(a.client_id) + ": " : ""}${a.baslik} ${{ video: "videosu", tasarim: "tasarımı" }[a.is_turu] || "afişi"}${a.durum === "revize" ? " (revize)" : ""}${a.teslim ? `, teslim ${a.teslim}` : ""}`, !!a.teslim && a.teslim <= yarin);
  for (const i of isler.filter(i => i.durum !== "bekliyor")) ver(i.departman, "", `${i.baslik}${i.durum === "revize" ? " (revize)" : ""}`);

  const insanlar = ekip.map(s => ({ ad: s.name, isler: [...cekimAktif.filter(c => c.shoot_date === bugun && c.assigned_to === s.id).map(c => `Çekim ${(c.shoot_time || "").slice(0, 5)} ${ad(c.client_id)}: ${c.title || ""}`), ...notlar.filter(n => (n.atananlar || []).includes(s.id) || (!(n.atananlar || []).length && n.olusturan_id === s.id)).map(n => `Not: ${[...n.metin].slice(0, 120).join("")}`)] })).filter(x => x.isler.length);
  const veri = {
    bugun, dun, eksik,
    ozet: { paylasim: topla(dunku.map(r => ({ n: r.paylasimlar.length })), "n"), hikaye: topla(dunku, "hikaye"), izlenme: topla(dunku.flatMap(r => r.paylasimlar), "izlenme"), takipciFark: topla(dunku, "takipciFark"), yapilamayan: yapilamayan.length, dunCekim: cekimAktif.filter(c => c.shoot_date === dun).length, bugunCekim: bugunCekim.length, bugunPaylasim: bugunPlan.length, onayBekleyen: isler.filter(i => i.durum === "bekliyor").length + afisler.filter(a => a.durum === "onayda").length },
    dunku, yapilamayan, dunCekim: cekimAktif.filter(c => c.shoot_date === dun).map(cekimYaz),
    bugunCekim, bugunPlan, gorusmeler: gorusmeler.map(g => ({ saat: trSaat(g.randevu_zamani), firma: g.firma_adi, yetkili: g.yetkili })), insanlar, dagitim, cekimTakvimi, durumlar,
  };
  await kaydet(db, `gunluk:${bugun}`, { tur: "gunluk", gun: bugun, veri });
  return veri;
}

async function kaydet(db, anahtar, satir) {
  // jsonb tek başına kalmış vekil karakterleri kabul etmez (yarım emoji)
  const temiz = { ...satir, veri: JSON.parse(JSON.stringify(satir.veri).replace(/\\u0000/g, "").replace(/\\ud[89a-f][0-9a-f]{2}/gi, "")), guncellendi_at: new Date().toISOString() };
  const g = await db.yaz(`ekip_raporlari?anahtar=eq.${encodeURIComponent(anahtar)}`, "PATCH", temiz);
  if (!g.length) await db.yaz("ekip_raporlari", "POST", { anahtar, ...temiz });
}

// Son 90 günün paylaşımlarından sorunları çıkarır. Her bulgu dayandığı sayıyla yazılır.
function bulgular({ medya, takipci, kota, hesap, bugun }) {
  const B = [], ekle = (onem, baslik, kanit, yap) => B.push({ onem, baslik, kanit, yap });
  const l = [...new Map(medya.filter(x => x.tur !== "story").map(x => [x.id, { ...x, gun: trGun(x.zaman), izlenme: Number(x.goruntulenme) || Number(x.erisim) || 0, etk: ["begeni", "yorum", "kaydetme", "paylasim"].reduce((s, k) => s + (Number(x[k]) || 0), 0) }])).values()].filter(x => x.gun >= gunEkle(bugun, -90)).sort((a, b) => a.gun < b.gun ? -1 : 1);
  const son30 = l.filter(x => x.gun >= gunEkle(bugun, -30)), onceki = l.filter(x => x.gun < gunEkle(bugun, -30));
  const olgun = l.filter(x => x.gun <= gunEkle(bugun, -3)), izlenmeYok = olgun.length > 0 && !olgun.some(x => x.izlenme > 0), normal = izlenmeYok ? null : ortanca(olgun.map(x => x.izlenme));
  const tur = (t) => olgun.filter(x => x.tur === t), say = (n) => Math.round(n).toLocaleString("tr-TR");
  const oran = (x) => Number(x.erisim) ? x.etk / Number(x.erisim) * 100 : NaN;
  const turler = ["reels", "carousel", "post"].map(t => ({ tur: TUR_AD[t], adet: tur(t).length, izlenme: Math.round(ortanca(tur(t).map(x => x.izlenme)) || 0), etkilesim: Number((ortanca(tur(t).map(oran)) || 0).toFixed(1)) })).filter(x => x.adet);
  if (!l.length) ekle("yuksek", "Son 90 günde hiç paylaşım yok", "0 paylaşım", "Haftada en az 3 paylaşımla hesabı yeniden hareketlendirin.");
  else {
    // Instagram sayı vermediyse "0 izleniyor" denmez; izlenmeye dayanan bulgular çıkarılmaz
    if (izlenmeYok) ekle("orta", "İzlenme sayıları okunamıyor", `${olgun.length} paylaşımın hiçbirinde izlenme sayısı gelmedi`, "Hesabın Instagram bağlantısı ve istatistik izni kontrol edilmeli; bu hesapta izlenme yorumu yapılamaz.");
    const sonGun = gunFarki(l[l.length - 1].gun, bugun);
    if (sonGun >= 5) ekle("yuksek", "Hesap sessiz kalmış", `Son paylaşım ${sonGun} gün önce`, "Bu hafta için hemen 2-3 paylaşım planlayın.");
    let ara = 0; for (let i = 1; i < l.length; i++) ara = Math.max(ara, gunFarki(l[i - 1].gun, l[i].gun));
    if (ara >= 8 && ara > sonGun) ekle("orta", "Paylaşımlar düzensiz", `90 gün içinde ${ara} gün hiç paylaşım yapılmamış`, "Paylaşımları haftanın sabit günlerine yayın.");
    const beklenen = ["post", "reels", "carousel"].reduce((s, t) => s + (kota[t] || 0), 0);
    if (beklenen && son30.length < beklenen * 0.8) ekle("yuksek", "Anlaşılan adedin altında kalınmış", `Son 30 günde ${son30.length} paylaşım, aylık anlaşma ${beklenen}`, "Eksik adetleri planlayıcıya yerleştirin.");
    if (kota.reels && son30.filter(x => x.tur === "reels").length < kota.reels * 0.7) ekle("orta", "Reels eksik", `Son 30 günde ${son30.filter(x => x.tur === "reels").length} reels, anlaşma ${kota.reels}`, "Yeni kişilere en çok reels ulaşır; çekim gününe en az 2 reels ekleyin.");
    else if (!kota.reels && olgun.length >= 8 && tur("reels").length / olgun.length < 0.15) ekle("orta", "Reels çok az", `${olgun.length} paylaşımın ${tur("reels").length} tanesi reels`, "Anlaşmada reels yoksa müşteriye reels eklemeyi önerin.");
    const a = ortanca(son30.filter(x => x.gun <= gunEkle(bugun, -3)).map(x => x.izlenme)), b = ortanca(onceki.map(x => x.izlenme));
    if (a !== null && b && son30.length >= 4 && onceki.length >= 4 && a < b * 0.75) ekle("yuksek", "İzlenme düşüyor", `Tipik izlenme ${say(b)} iken son 30 günde ${say(a)}`, "Son ayın paylaşımlarını önceki aylarla karşılaştırıp tutan türe dönün.");
    const guclu = [...turler].filter(x => x.adet >= 4).sort((x, y) => y.izlenme - x.izlenme);
    if (guclu.length > 1 && guclu[0].izlenme > guclu[guclu.length - 1].izlenme * 1.8) { const z = guclu[guclu.length - 1]; ekle("orta", `${z.tur} türü zayıf`, `${z.tur} tipik ${say(z.izlenme)}, ${guclu[0].tur} tipik ${say(guclu[0].izlenme)} izleniyor`, `${z.tur} tasarımlarını değiştirin, konuların bir kısmını ${guclu[0].tur} olarak çekin.`); }
    if (hesap?.takipci && normal !== null && olgun.length >= 6 && normal < hesap.takipci * 0.1) ekle("yuksek", "Takipçilerin çoğu paylaşımları görmüyor", `${say(hesap.takipci)} takipçi var, tipik paylaşım ${say(normal)} izleniyor`, "İlk karede ya da ilk 2 saniyede merak uyandıran içeriklere geçin.");
    const yorumsuz = olgun.filter(x => !Number(x.yorum)).length;
    if (olgun.length >= 8 && yorumsuz / olgun.length > 0.7) ekle("orta", "Paylaşımlar yorum almıyor", `${olgun.length} paylaşımın ${yorumsuz} tanesinde hiç yorum yok`, "Açıklamaları cevaplanacak bir soruyla bitirin.");
    const kg = ortanca(olgun.filter(x => Number(x.erisim)).map(x => ((Number(x.kaydetme) || 0) + (Number(x.paylasim) || 0)) / Number(x.erisim) * 100));
    if (kg !== null && olgun.length >= 8 && kg < 0.3) ekle("orta", "İçerikler kaydedilmiyor ve gönderilmiyor", `Tipik paylaşımda görenlerin yüzde ${kg.toFixed(1).replace(".", ",")} kadarı kaydediyor ya da gönderiyor`, "Liste, tarif, önce/sonra gibi saklanacak içerikler ekleyin.");
    const kisa = olgun.filter(x => (x.aciklama || "").trim().length < 25).length;
    if (olgun.length >= 8 && kisa / olgun.length > 0.4) ekle("dusuk", "Açıklamalar çok kısa", `${olgun.length} paylaşımın ${kisa} tanesinde açıklama yok ya da tek kelime`, "Ne olduğu, nerede olduğu ve ne yapılacağı yazılsın.");
  }
  const t = takipci.filter(x => x.takipci != null);
  let hareket = null;
  if (t.length > 1) {
    hareket = { bas: t[0].takipci, son: t[t.length - 1].takipci, fark: t[t.length - 1].takipci - t[0].takipci, gun: gunFarki(t[0].gun, t[t.length - 1].gun) };
    if (hareket.gun >= 14 && hareket.fark <= -5) ekle("yuksek", "Takipçi kaybediliyor", `${hareket.gun} günde ${say(-hareket.fark)} takipçi azalmış`, "Yeni kişilere ulaşan reels sayısını artırın, yerel hedefli küçük bir reklam düşünün.");
    else if (hareket.gun >= 14 && hareket.fark / Math.max(1, hareket.bas) / hareket.gun * 30 < 0.01) ekle("orta", "Takipçi artışı durmuş", `${hareket.gun} günde ${say(hareket.fark)} yeni takipçi (toplam ${say(hareket.son)})`, "Ortak paylaşım, konum etiketi ve yeni kişilere ulaşan reels kullanın.");
  }
  const sira = { yuksek: 0, orta: 1, dusuk: 2 };
  const ornek = (x) => ({ gun: x.gun, tur: TUR_AD[x.tur] || x.tur, izlenme: x.izlenme, begeni: x.begeni, yorum: x.yorum, kaydetme: x.kaydetme, gonderme: x.paylasim, aciklama: (x.aciklama || "").replace(/\s+/g, " "), baglanti: x.baglanti });
  const s = [...olgun].sort((x, y) => y.izlenme - x.izlenme);
  return { bulgular: B.sort((x, y) => sira[x.onem] - sira[y.onem]), sayilar: { paylasim90: l.length, paylasim30: son30.length, normal: normal === null ? null : Math.round(normal), turler, hareket, takipci: hesap?.takipci ?? null }, iyi: s.slice(0, 5).map(ornek), zayif: s.slice(5).slice(-5).reverse().map(ornek) };
}

async function hesapTara(m, bugun = bugunTr()) {
  const db = veritabani(), hesaplar = musteriHesaplari(m);
  const [y, a] = bugun.split("-").map(Number), aylar = [0, 1, 2, 3].map(i => new Date(Date.UTC(y, a - 1 - i, 1)).toISOString().slice(0, 7));
  const sonuc = [];
  for (const h of hesaplar) {
    try {
      const veriler = [];
      for (const ay of aylar) veriler.push(await istatistikOnbellekli(m.id, h.id, ay, false, h.birincil));
      const takipci = h.birincil ? await db.oku(`ig_takipci_gunluk?client_id=eq.${m.id}&gun=gte.${gunEkle(bugun, -60)}&select=gun,takipci&order=gun`) : [];
      const hesap = veriler[0]?.hesap;
      sonuc.push({ hesap: hesap?.kullanici || h.kullanici, ...bulgular({ medya: veriler.flatMap(v => v.medya || []), takipci, kota: h.birincil ? anlasma(m) : {}, hesap, bugun }) });
    } catch (e) { sonuc.push({ hesap: h.kullanici, hata: e.message }); }
  }
  await kaydet(db, `hesap:${m.id}`, { tur: "hesap", gun: bugun, client_id: m.id, veri: { musteri: m.name, hesaplar: sonuc, bagli: hesaplar.length > 0 } });
  return sonuc;
}

async function hepsiniTara() {
  const musteriler = (await veritabani().oku("clients?deleted_at=is.null&select=*&order=name")).filter(ajansMusterisi);
  const kuyruk = [...musteriler], cikti = [];
  // Instagram'ı yormamak için aynı anda 3 müşteri
  await Promise.all([1, 2, 3].map(async () => { for (let m; (m = kuyruk.shift());) { try { const s = await hesapTara(m); cikti.push({ musteri: m.name, sorun: s.reduce((t, h) => t + (h.bulgular?.length || 0), 0), hata: s.filter(h => h.hata).map(h => h.hata) }); } catch (e) { cikti.push({ musteri: m.name, hata: [e.message] }); } } }));
  return cikti;
}

module.exports = { gunlukRapor, hepsiniTara, bulgular, donem, anlasma };
