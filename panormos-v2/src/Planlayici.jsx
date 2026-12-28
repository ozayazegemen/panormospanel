import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./supabaseClient";
import { T } from "./theme";
import { Btn, Select, Input, Textarea, Modal, FormField, StatCard, swalAlert, swalConfirm, panelFetch, downloadPdfFromHTML, openPrintWindow, loadQuoteSettings,
  raporHTML, raporKapak, raporKPI, raporBolum, raporIkili, raporKutu, raporTablo, raporVurgular, grafikCubuk, grafikCizgi, grafikHalka, grafikYatayCubuk, rSayi, rKisa, rDegisim, RAPOR_PALET } from "./App.jsx";
import IcerikAnaliz from "./IcerikAnaliz.jsx";
import { MusteriReklamlari, reklamAmacAdi, reklamParaYaz } from "./Reklamlar.jsx";

// Panel → Planlayıcı: müşterilerin Reels, Post, Kaydırmalı ve Hikaye paylaşımları.
// Dosya yüklenir, tarih ve saat seçilir; sunucu her 5 dakikada zamanı geleni Instagram'a gönderir.
// Paylaşılınca "publishes" kaydı düşer, müşterinin o ayki hakkından (Aylık Paylaşım Anlaşması) eksilir.

const TURLER = [
  { id: "reels", label: "Reels", ikon: "🎬" },
  { id: "post", label: "Post", ikon: "📷" },
  { id: "carousel", label: "Kaydırmalı", ikon: "🖼️" },
  { id: "story", label: "Hikaye", ikon: "⭕" },
];
const turAdi = (id) => TURLER.find(t => t.id === id)?.label || id;
const DURUM = {
  bekliyor: { l: "Planlandı", c: T.blueText || "#4D8DFF" },
  hazirlaniyor: { l: "Hazır, saatinde yayınlanır", c: T.amberText || "#E8A100" },
  paylasildi: { l: "Paylaşıldı", c: T.greenText || "#2DBE6C" },
  hata: { l: "Hata", c: T.redText || "#E5484D" },
  iptal: { l: "İptal", c: T.textMuted },
};
const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const GUNLER = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const ayAnahtari = (d) => { const x = new Date(d); return `${x.getFullYear()}-${x.getMonth()}`; };
const ikiHane = (n) => String(n).padStart(2, "0");
const yerelGun = (d) => { const x = new Date(d); return `${x.getFullYear()}-${ikiHane(x.getMonth() + 1)}-${ikiHane(x.getDate())}`; };
const yerelSaat = (d) => { const x = new Date(d); return `${ikiHane(x.getHours())}:${ikiHane(x.getMinutes())}`; };
const zamanYaz = (d) => { const x = new Date(d); return `${x.getDate()} ${AYLAR[x.getMonth()]} ${GUNLER[x.getDay()]} · ${yerelSaat(x)}`; };
const guvenliAd = (ad) => ad.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-80);

// Müşterinin bağlı Instagram hesapları: birincil (clients.ig_user_id) + ek hesaplar (clients.ig_ek_hesaplar)
const musteriHesaplari = (bag) => {
  const l = [];
  if (bag?.ig_user_id) l.push({ id: String(bag.ig_user_id), kullanici: bag.ig_kullanici_adi || null, birincil: true });
  for (const h of (Array.isArray(bag?.ig_ek_hesaplar) ? bag.ig_ek_hesaplar : [])) if (h?.ig_user_id && !l.find(x => x.id === String(h.ig_user_id))) l.push({ id: String(h.ig_user_id), kullanici: h.ig_kullanici_adi || null, birincil: false });
  return l;
};
// Depoya yüzde göstererek yükler. supabase-js'in upload() çağrısı ilerleme bildirmediği için
// doğrudan depolama adresine XMLHttpRequest ile gönderilir; oturum anahtarı ve anon anahtar başlığa konur.
const DEPO_ADRESI = "https://kmxhsyjtyukrxrzoowag.supabase.co";
const DEPO_ANON = "sb_publishable_8FkJ2hortwsLn57lLZMEwQ_vS29JgwT";
export async function depoyaYukleIlerlemeli(depo, yol, dosya, ilerleme) {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error("Oturum bulunamadı, sayfayı yenileyip tekrar giriş yapın.");
  const hedef = `${DEPO_ADRESI}/storage/v1/object/${depo}/${yol.split("/").map(encodeURIComponent).join("/")}`;
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", hedef);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("apikey", DEPO_ANON);
    xhr.setRequestHeader("Content-Type", dosya.type || "application/octet-stream");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.setRequestHeader("cache-control", "max-age=3600");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && ilerleme) ilerleme(e.loaded / e.total, e.loaded, e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let mesaj = ""; try { const j = JSON.parse(xhr.responseText); mesaj = j.message || j.error || ""; } catch (e) { mesaj = xhr.responseText; }
      if (xhr.status === 413 || /maximum allowed size|too large|exceed/i.test(mesaj)) mesaj = "Dosya, depolamanın izin verdiği boyuttan büyük.";
      reject(new Error(mesaj || `Sunucu hatası (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("İnternet bağlantısı koptu."));
    xhr.ontimeout = () => reject(new Error("Yükleme zaman aşımına uğradı."));
    xhr.send(dosya);
  });
}
// ── Görsel tasarlandığı gibi paylaşılır ──
// Panel görseli kırpmaz, boşluk eklemez, küçültmez. Instagram yalnız JPEG (en çok 8 MB, sRGB) aldığı için PNG/WebP ve
// geniş renk profilli dosyalar aynı ölçüde, aynı kadrajla JPEG'e çevrilir. Instagram'ın yeni dikey ölçüsü 3:4 (1080×1440)
// 14.12.2026'dan beri olduğu gibi gönderilir. Meta'nın paylaşım belgesi o tarihte hâlâ 4:5–1.91:1 yazıyordu; Instagram 3:4'ü
// reddederse hata planın üzerinde görünür (görsel yine değiştirilmez). 3:4'ten uzun ya da 1.91:1'den geniş oran planlanmaz.
const IG_BOYUT = 8 * 1048576;
const ORAN_PAYI = 0.01;
const oranUygunMu = (o) => o >= 0.75 * (1 - ORAN_PAYI) && o <= 1.91 * (1 + ORAN_PAYI);
const oranAyniMi = (a, b) => Math.abs(a - b) / b <= ORAN_PAYI;
async function gorselAc(kaynak) {
  const adres = typeof kaynak === "string" ? kaynak : URL.createObjectURL(kaynak);
  try {
    return await new Promise((tamam, hata) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => tamam(i); i.onerror = () => hata(new Error("Görsel açılamadı.")); i.src = adres; });
  } finally { if (typeof kaynak !== "string") setTimeout(() => URL.revokeObjectURL(adres), 0); }
}
async function videoBilgisi(kaynak) {
  const adres = typeof kaynak === "string" ? kaynak : URL.createObjectURL(kaynak);
  try {
    return await new Promise((tamam) => {
      const v = document.createElement("video"); v.preload = "metadata"; v.muted = true;
      const zaman = setTimeout(() => tamam(null), 8000);
      v.onloadedmetadata = () => { clearTimeout(zaman); tamam({ en: v.videoWidth, boy: v.videoHeight, sure: v.duration || 0 }); };
      v.onerror = () => { clearTimeout(zaman); tamam(null); };
      v.src = adres;
    });
  } finally { if (typeof kaynak !== "string") setTimeout(() => URL.revokeObjectURL(adres), 0); }
}
// Yapay zekâya gösterilecek küçük kopyalar (base64 JPEG). Paylaşılan dosyaya dokunulmaz.
const AI_KENAR = 768;
function kucukKopya(kaynak, en, boy) {
  const o = Math.min(1, AI_KENAR / Math.max(en, boy)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(en * o)); c.height = Math.max(1, Math.round(boy * o));
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(kaynak, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.75).split(",")[1];
}
async function videoKareleri(kaynak, adet) {
  const adres = typeof kaynak === "string" ? kaynak : URL.createObjectURL(kaynak), v = document.createElement("video");
  const bekle = (olay, baslat) => new Promise((tamam, hata) => {
    const bitir = (f, x) => { clearTimeout(z); v.removeEventListener(olay, ok); v.removeEventListener("error", yok); f(x); };
    const ok = () => bitir(tamam), yok = () => bitir(hata, new Error("Video bu tarayıcıda açılamadı. MP4 (H.264) olarak dışa aktarıp deneyin."));
    const z = setTimeout(() => bitir(hata, new Error("Videodan görüntü alınamadı, yeniden deneyin.")), 20000);
    v.addEventListener(olay, ok); v.addEventListener("error", yok); baslat();
  });
  try {
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.crossOrigin = "anonymous";
    await bekle("loadeddata", () => { v.src = adres; });
    const sure = Number.isFinite(v.duration) ? v.duration : 0, kareler = [];
    if (!v.videoWidth) throw new Error("Videonun görüntüsü okunamadı. MP4 (H.264) olarak dışa aktarıp deneyin.");
    for (let i = 0; i < adet; i++) {
      const t = sure * (i + 0.5) / adet;
      await bekle("seeked", () => { v.currentTime = t; });
      kareler.push({ veri: kucukKopya(v, v.videoWidth, v.videoHeight), saniye: Math.round(t) });
    }
    return kareler;
  } finally { v.removeAttribute("src"); v.load(); if (typeof kaynak !== "string") URL.revokeObjectURL(adres); }
}
// Videonun sesi: küçük, tek kanallı WAV (en çok ilk 100 sn) olarak döner; ses yoksa ya da okunamıyorsa null, metin karelerden yazılır
async function videoSesi(kaynak) {
  let ac;
  try {
    const dosya = typeof kaynak === "string" ? await (await fetch(kaynak)).blob() : kaynak;
    if (dosya.size > 250 * 1048576) return null;
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const ses = await ac.decodeAudioData(await dosya.arrayBuffer()), hiz = 12000, sure = Math.min(ses.duration, 100);
    const oc = new OfflineAudioContext(1, Math.ceil(sure * hiz), hiz), k = oc.createBufferSource();
    k.buffer = ses; k.connect(oc.destination); k.start();
    const ornek = (await oc.startRendering()).getChannelData(0);
    if (!ornek.some(x => Math.abs(x) > 0.01)) return null; // sessiz
    const b = new DataView(new ArrayBuffer(44 + ornek.length * 2)), yaz = (p, t) => [...t].forEach((c, i) => b.setUint8(p + i, c.charCodeAt(0)));
    yaz(0, "RIFF"); b.setUint32(4, 36 + ornek.length * 2, true); yaz(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, hiz, true); b.setUint32(28, hiz * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); yaz(36, "data"); b.setUint32(40, ornek.length * 2, true);
    ornek.forEach((x, i) => b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
    return await new Promise((tamam, hata) => { const o = new FileReader(); o.onload = () => tamam(String(o.result).split(",")[1]); o.onerror = hata; o.readAsDataURL(new Blob([b.buffer])); });
  } catch (e) { return null; } finally { try { ac?.close(); } catch (e) { /* kapalı */ } }
}
// Dosyanın başında geniş renk profili adı geçiyor mu (JPEG/PNG içindeki ICC profili)
async function genisRenkMi(dosya) {
  try { const t = new TextDecoder("latin1").decode(await dosya.slice(0, 262144).arrayBuffer()); return /Display P3|Adobe RGB|ProPhoto|DCI-P3|Rec\.? ?2020/i.test(t); } catch (e) { return false; }
}
// Yalnız dosya biçimi değişir; ölçü ve kadraj aynı kalır. Uygun JPEG'e hiç dokunulmaz.
async function gorselHazirla(dosya) {
  const jpeg = /jpe?g/i.test(dosya.type);
  if (jpeg && dosya.size <= IG_BOYUT && !(await genisRenkMi(dosya))) return dosya;
  const img = await gorselAc(dosya);
  const en0 = img.naturalWidth, boy0 = img.naturalHeight;
  // Çözünürlük hiçbir durumda düşürülmez; Instagram'ın 8 MB sınırı aşılırsa yalnız JPEG sıkıştırması kademeli artırılır
  const t = document.createElement("canvas"); t.width = en0; t.height = boy0;
  const c = t.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, en0, boy0); c.drawImage(img, 0, 0, en0, boy0);
  let blob = null;
  for (const kalite of [0.97, 0.94, 0.9, 0.85, 0.8]) {
    blob = await new Promise((tamam, hata) => t.toBlob(b => b ? tamam(b) : hata(new Error("JPEG'e çevrilemedi.")), "image/jpeg", kalite));
    if (blob.size <= IG_BOYUT) break;
  }
  if (blob.size > IG_BOYUT) throw new Error(`Instagram en çok 8 MB görsel kabul ediyor; bu görsel ${en0}×${boy0} ölçüsünde sığmadı. Çözünürlüğü düşürülmedi, plan kaydedilmedi.`);
  return new File([blob], dosya.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
}
const mbYaz = (b) => (b / 1048576).toFixed(b >= 10485760 ? 0 : 1) + " MB";

const hesapAdi = (bag, igId) => { const l = musteriHesaplari(bag); const h = igId ? l.find(x => x.id === String(igId)) : l[0]; return h ? `@${h.kullanici || h.id}` : ""; };

// Müşterinin seçilen aydaki Instagram hakkı: anlaşma, paylaşılan, planlanan, kalan
function hakHesapla(client, tur, tarih, planlar, haricId = null) {
  const hak = parseInt(client?.quotaDetail?.instagram?.[tur]) || 0;
  const ay = ayAnahtari(tarih);
  const paylasilan = (client?.publishesList || []).filter(p => p.platform === "instagram" && p.contentType === tur && p.publishedAt && ayAnahtari(p.publishedAt) === ay).reduce((s, p) => s + (p.quantity || 1), 0);
  const planlanan = planlar.filter(p => p.client_id === client?.id && p.icerik_turu === tur && p.id !== haricId && (p.durum === "bekliyor" || p.durum === "hazirlaniyor") && ayAnahtari(p.zaman) === ay).length;
  return { hak, paylasilan, planlanan, kalan: hak - paylasilan - planlanan };
}

function Rozet({ durum }) {
  const d = DURUM[durum] || DURUM.bekliyor;
  return <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 7, color: d.c, background: d.c + "1F", whiteSpace: "nowrap" }}>{d.l}</span>;
}

export default function PlanlayiciPage({ clients, currentStaff, onPaylasildi }) {
  const [planlar, setPlanlar] = useState([]);
  const [igBag, setIgBag] = useState({}); // client_id → { ig_user_id, ig_kullanici_adi }
  const [yukleniyor, setYukleniyor] = useState(true);
  const [sekme, setSekme] = useState("takvim");
  const [musteriFiltre, setMusteriFiltre] = useState("");
  const [haftaBasi, setHaftaBasi] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; });
  const [form, setForm] = useState(null);
  const paylasilanSayi = useRef(null);

  const yenile = async () => {
    const once = new Date(); once.setDate(once.getDate() - 75);
    const [{ data: p, error }, { data: c }] = await Promise.all([
      supabase.from("planli_paylasimlar").select("*").gte("zaman", once.toISOString()).order("zaman", { ascending: true }),
      // Ek hesap sütunu henüz yoksa (planlayici-coklu-hesap.sql çalıştırılmadıysa) eski alanlarla devam eder
      supabase.from("clients").select("id,ig_user_id,ig_kullanici_adi,ig_ek_hesaplar").then(r => r.error ? supabase.from("clients").select("id,ig_user_id,ig_kullanici_adi") : r),
    ]);
    if (error) { setYukleniyor(false); swalAlert("Planlayıcı açılamadı: " + error.message + "\n\nSupabase'de supabase/planlayici-kurulum.sql dosyası çalıştırılmalı."); return; }
    setPlanlar(p || []);
    // Yeni bir paylaşım çıktıysa müşterilerin hak sayıları da tazelenir (sayfa yenilemeye gerek kalmaz)
    const cikan = (p || []).filter(x => x.durum === "paylasildi").length;
    if (paylasilanSayi.current !== null && cikan !== paylasilanSayi.current && onPaylasildi) onPaylasildi();
    paylasilanSayi.current = cikan;
    const m = {}; (c || []).forEach(x => { m[x.id] = x; }); setIgBag(m);
    setYukleniyor(false);
  };
  useEffect(() => { yenile(); const t = setInterval(yenile, 60000); return () => clearInterval(t); }, []);

  const aktifMusteriler = useMemo(() => (clients || []).filter(c => !c.deletedAt).sort((a, b) => a.name.localeCompare(b.name, "tr")), [clients]);
  const musteriAdi = (id) => aktifMusteriler.find(c => c.id === id)?.name || "—";
  // Ayrılan müşterilerin paylaşımları listede görünmez (tekrar aktif edilince geri gelir)
  const aktifIdler = useMemo(() => new Set(aktifMusteriler.map(c => c.id)), [aktifMusteriler]);
  const gorunen = planlar.filter(p => aktifIdler.has(p.client_id) && (!musteriFiltre || p.client_id === musteriFiltre));
  const yaklasan = gorunen.filter(p => p.durum === "bekliyor" || p.durum === "hazirlaniyor").length;
  const hatali = gorunen.filter(p => p.durum === "hata").length;
  const buAyPaylasilan = gorunen.filter(p => p.durum === "paylasildi" && ayAnahtari(p.paylasildi_at || p.zaman) === ayAnahtari(new Date())).length;

  const yeniAc = (gun) => {
    const d = gun ? new Date(gun) : new Date(Date.now() + 3600000);
    setForm({ id: null, client_id: musteriFiltre || "", ig_user_id: "", icerik_turu: "reels", aciklama: "", gun: yerelGun(d), saat: gun ? "19:00" : yerelSaat(d), dosyalar: [], yeniDosyalar: [], kapakTur: "", kapakMs: 0, kapakYol: "", kapakDosya: null });
  };
  const duzenle = (p) => setForm({ id: p.id, client_id: p.client_id, ig_user_id: p.ig_user_id || "", icerik_turu: p.icerik_turu, aciklama: p.aciklama || "", gun: yerelGun(p.zaman), saat: yerelSaat(p.zaman), dosyalar: p.dosyalar || [], yeniDosyalar: [], durum: p.durum, ...(() => { const k = (p.dosyalar || [])[0] || {}; return { kapakTur: k.kapak ? "foto" : (Number(k.kapak_ms) > 0 ? "kare" : ""), kapakMs: Number(k.kapak_ms) || 0, kapakYol: k.kapak || "", kapakDosya: null }; })() });

  const simdiPaylas = async (p) => {
    if (!(await swalConfirm(`${musteriAdi(p.client_id)} için bu ${turAdi(p.icerik_turu)} şimdi Instagram'a gönderilsin mi?`))) return;
    if (p.durum === "hata") await supabase.from("planli_paylasimlar").update({ durum: "bekliyor", hata: null, meta: {}, updated_at: new Date().toISOString() }).eq("id", p.id);
    const r = await panelFetch("/.netlify/functions/planlayici", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ islem: "simdi", id: p.id }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) swalAlert("Gönderilemedi: " + (j.error || r.status));
    else swalAlert("Instagram'a gönderildi\n\nVideo ise Instagram'ın işlemesi birkaç dakika sürer; panel kendiliğinden tamamlar.");
    yenile();
  };
  const iptal = async (p) => {
    if (!(await swalConfirm("Bu planlı paylaşım iptal edilsin mi? (Dosyalar silinmez, tekrar planlanabilir.)"))) return;
    await supabase.from("planli_paylasimlar").update({ durum: "iptal", updated_at: new Date().toISOString() }).eq("id", p.id);
    yenile();
  };
  const sil = async (p) => {
    if (!(await swalConfirm("Bu planlı paylaşım ve yüklenen dosyaları kalıcı olarak silinsin mi?"))) return;
    const yollar = (p.dosyalar || []).flatMap(d => [d.yol, d.kapak]).filter(Boolean);
    if (yollar.length) await supabase.storage.from("planlayici").remove(yollar);
    await supabase.from("planli_paylasimlar").delete().eq("id", p.id);
    yenile();
  };

  const kart = (p) => {
    const ilk = (p.dosyalar || [])[0];
    return <div key={p.id} style={{ background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 12px", marginBottom: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", marginBottom: 4 }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: T.textPrimary }}>{TURLER.find(t => t.id === p.icerik_turu)?.ikon} {musteriAdi(p.client_id)}{musteriHesaplari(igBag[p.client_id]).length > 1 && <span style={{ color: T.textMuted, fontWeight: 500 }}> · {hesapAdi(igBag[p.client_id], p.ig_user_id)}</span>}</div>
        <Rozet durum={p.durum} />
      </div>
      <div style={{ fontSize: 11.5, color: T.textSecondary }}>{yerelSaat(p.zaman)} · {turAdi(p.icerik_turu)} · {(p.dosyalar || []).length} dosya{ilk?.tur === "video" ? " (video)" : ""}</div>
      {p.aciklama && <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.aciklama}</div>}
      {p.hata && <div style={{ fontSize: 11.5, color: DURUM.hata.c, marginTop: 4 }}>{p.hata}</div>}
      <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
        {(p.durum === "bekliyor" || p.durum === "hata" || p.durum === "iptal") && <Btn onClick={() => duzenle(p)} style={{ fontSize: 11, padding: "4px 9px" }}>Düzenle</Btn>}
        {(p.durum === "bekliyor" || p.durum === "hata") && <Btn onClick={() => simdiPaylas(p)} style={{ fontSize: 11, padding: "4px 9px" }}>{p.durum === "hata" ? "Tekrar dene" : "Şimdi paylaş"}</Btn>}
        {p.durum === "bekliyor" && <Btn onClick={() => iptal(p)} style={{ fontSize: 11, padding: "4px 9px" }}>İptal</Btn>}
        {p.baglanti && <Btn onClick={() => window.open(p.baglanti, "_blank")} style={{ fontSize: 11, padding: "4px 9px" }}>Instagram'da aç</Btn>}
        {p.durum !== "hazirlaniyor" && <Btn onClick={() => sil(p)} style={{ fontSize: 11, padding: "4px 9px" }}>Sil</Btn>}
      </div>
    </div>;
  };

  const gunler = Array.from({ length: 7 }, (_, i) => { const d = new Date(haftaBasi); d.setDate(d.getDate() + i); return d; });
  const secili = aktifMusteriler.find(c => c.id === musteriFiltre);

  if (yukleniyor) return <div style={{ color: T.textMuted, padding: 20 }}>Yükleniyor…</div>;
  return <div>
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 16 }}>
      {[["takvim", "📅 Haftalık takvim"], ["liste", "📋 Liste"], ["hesaplar", "🔗 Instagram hesapları"]].map(([id, l]) => <Btn key={id} variant={sekme === id ? "primary" : "ghost"} onClick={() => setSekme(id)}>{l}</Btn>)}
      <div style={{ flex: 1 }} />
      <div style={{ minWidth: 220 }}><Select value={musteriFiltre} onChange={e => setMusteriFiltre(e.target.value)}><option value="">Tüm müşteriler</option>{aktifMusteriler.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
      <Btn variant="primary" onClick={() => yeniAc(null)}>+ Yeni paylaşım planla</Btn>
    </div>

    {/* Müşteri sekmeleri: Instagram'ı bağlı ya da planı olan müşteriler; sayı = sıradaki paylaşım */}
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
      {[{ id: "", name: "Tümü" }, ...aktifMusteriler.filter(c => igBag[c.id]?.ig_user_id || planlar.some(p => p.client_id === c.id))].map(c => {
        const n = planlar.filter(p => (!c.id || p.client_id === c.id) && (p.durum === "bekliyor" || p.durum === "hazirlaniyor")).length;
        const h = planlar.filter(p => (!c.id || p.client_id === c.id) && p.durum === "hata").length;
        const aktif = musteriFiltre === c.id;
        return <button key={c.id || "hepsi"} onClick={() => setMusteriFiltre(c.id)} style={{ fontSize: 12, fontWeight: 700, padding: "7px 12px", borderRadius: 10, cursor: "pointer", border: `1.5px solid ${aktif ? T.amber : T.border}`, background: aktif ? T.amber : T.bgCard, color: aktif ? T.white : T.textPrimary, display: "inline-flex", alignItems: "center", gap: 6 }}>
          {c.name}
          {n > 0 && <span style={{ fontSize: 10.5, padding: "1px 7px", borderRadius: 8, background: aktif ? "rgba(255,255,255,.25)" : T.bgInput, color: aktif ? T.white : T.textSecondary }}>{n}</span>}
          {h > 0 && <span title="Hatalı" style={{ fontSize: 10.5, padding: "1px 7px", borderRadius: 8, background: T.redText || "#E5484D", color: "#fff" }}>{h}</span>}
        </button>;
      })}
    </div>

    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 16 }}>
      <StatCard label="Sırada bekleyen" value={yaklasan} />
      <StatCard label="Bu ay otomatik paylaşılan" value={buAyPaylasilan} color={T.greenText} />
      <StatCard label="Hatalı" value={hatali} color={hatali ? T.redText : undefined} sub={hatali ? "Kartlarda nedeni yazıyor" : ""} />
    </div>

    {secili && <div style={{ background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: 14, padding: 14, marginBottom: 16 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: T.textSecondary, marginBottom: 10 }}>{secili.name} · {AYLAR[new Date().getMonth()]} ayı Instagram hakları {musteriHesaplari(igBag[secili.id]).length ? `· ${musteriHesaplari(igBag[secili.id]).map(h => "@" + (h.kullanici || h.id)).join(", ")}` : "· Instagram hesabı bağlı değil"}</div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {TURLER.map(t => { const h = hakHesapla(secili, t.id, new Date(), planlar); if (!h.hak && !h.paylasilan && !h.planlanan) return null;
          return <div key={t.id} style={{ padding: "8px 12px", borderRadius: 10, background: T.bgInput, fontSize: 12, color: T.textPrimary }}>
            <b>{t.ikon} {t.label}</b>: hak {h.hak} · paylaşılan {h.paylasilan} · planlanan {h.planlanan} · <b style={{ color: h.kalan < 0 ? T.redText : T.greenText }}>kalan {h.kalan}</b>
          </div>; })}
      </div>
    </div>}

    {sekme === "takvim" && <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}>
        <Btn onClick={() => { const d = new Date(haftaBasi); d.setDate(d.getDate() - 7); setHaftaBasi(d); }}>‹ Önceki hafta</Btn>
        <div style={{ fontSize: 13, fontWeight: 700, color: T.textPrimary }}>{gunler[0].getDate()} {AYLAR[gunler[0].getMonth()]} – {gunler[6].getDate()} {AYLAR[gunler[6].getMonth()]}</div>
        <Btn onClick={() => { const d = new Date(haftaBasi); d.setDate(d.getDate() + 7); setHaftaBasi(d); }}>Sonraki hafta ›</Btn>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10 }}>
        {gunler.map(g => { const bugun = yerelGun(g) === yerelGun(new Date()); const o = gorunen.filter(p => yerelGun(p.zaman) === yerelGun(g));
          return <div key={g.toISOString()} style={{ background: T.bgSurface, border: `1.5px solid ${bugun ? T.amber : T.border}`, borderRadius: 14, padding: 10, minHeight: 140 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: T.textPrimary }}>{GUNLER[g.getDay()]} {g.getDate()}</div>
              <button onClick={() => yeniAc(g)} title="Bu güne planla" style={{ border: "none", background: "transparent", color: T.textMuted, cursor: "pointer", fontSize: 16 }}>+</button>
            </div>
            {o.map(kart)}
          </div>; })}
      </div>
    </div>}

    {sekme === "liste" && <div>
      {[["Sırada", gorunen.filter(p => p.durum === "bekliyor" || p.durum === "hazirlaniyor" || p.durum === "hata")], ["Paylaşılanlar ve iptaller", gorunen.filter(p => p.durum === "paylasildi" || p.durum === "iptal").reverse()]].map(([baslik, l]) =>
        <div key={baslik} style={{ marginBottom: 18 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: T.textSecondary, marginBottom: 8 }}>{baslik} ({l.length})</div>
          {l.length === 0 && <div style={{ fontSize: 12, color: T.textMuted }}>Kayıt yok.</div>}
          {l.map(p => <div key={p.id}><div style={{ fontSize: 11, color: T.textMuted, margin: "6px 0 3px" }}>{zamanYaz(p.zaman)}</div>{kart(p)}</div>)}
        </div>)}
    </div>}

    {sekme === "hesaplar" && <HesapEslestir musteriler={aktifMusteriler} igBag={igBag} onDegisti={yenile} />}

    {form && <PlanFormu form={form} setForm={setForm} musteriler={aktifMusteriler} planlar={planlar} igBag={igBag} currentStaff={currentStaff} onKaydedildi={() => { setForm(null); yenile(); }} />}
  </div>;
}

function PlanFormu({ form, setForm, musteriler, planlar, igBag, currentStaff, onKaydedildi }) {
  const [kaydediyor, setKaydediyor] = useState(false);
  const [yukleme, setYukleme] = useState(null); // { sira, toplam, ad, yuzde, yuklenen, boyut, genelYuzde }
  const client = musteriler.find(c => c.id === form.client_id);
  const hesaplar = musteriHesaplari(igBag[form.client_id]);
  const tarih = form.gun && form.saat ? new Date(`${form.gun}T${form.saat}`) : new Date();
  const { v: aktifV, yogun } = useAktifSaat(form.client_id, hesaplar.length > 1 ? form.ig_user_id : "", hesaplar.length > 0);
  const h = client ? hakHesapla(client, form.icerik_turu, tarih, planlar, form.id) : null;
  const tumDosyalar = [...(form.dosyalar || []).map(d => ({ ...d, eski: true })), ...form.yeniDosyalar.map(f => ({ ad: f.name, tur: f.type.startsWith("video") ? "video" : "resim", dosya: f }))];
  const kabul = form.icerik_turu === "reels" ? "video/mp4,video/quicktime" : "image/jpeg,image/png,video/mp4,video/quicktime";

  // Kapak alanı: ilk dosya video ise ve tür Reels ya da Post ise (Instagram videolu postu Reels olarak yayınlar)
  const kapakOlur = (form.icerik_turu === "reels" || form.icerik_turu === "post") && tumDosyalar[0]?.tur === "video";
  const ilkVideo = kapakOlur ? tumDosyalar[0] : null;
  const [videoAdres, setVideoAdres] = useState("");
  const [videoSure, setVideoSure] = useState(0);
  const [kapakOnizleme, setKapakOnizleme] = useState("");
  // Yüklenen dosyaların önizlemesi: düzenlerken neyin yüklendiği görünsün. Depodakiler için 1 saatlik bağlantı alınır,
  // yeni seçilenler doğrudan bilgisayardan gösterilir.
  const [onizleme, setOnizleme] = useState({}); // depo yolu → bağlantı ("" = açılamadı)
  const yerelAdresler = useRef(new Map());
  const yerelAdres = (f) => { const m = yerelAdresler.current; if (!m.has(f)) m.set(f, URL.createObjectURL(f)); return m.get(f); };
  useEffect(() => () => { yerelAdresler.current.forEach(u => URL.revokeObjectURL(u)); }, []);
  const eskiYollar = (form.dosyalar || []).map(d => d.yol).filter(Boolean).join("|");
  useEffect(() => {
    const eksik = eskiYollar.split("|").filter(y => y && onizleme[y] === undefined);
    if (!eksik.length) return;
    let iptal = false;
    supabase.storage.from("planlayici").createSignedUrls(eksik, 3600).then(({ data }) => {
      if (iptal) return;
      const m = {}; eksik.forEach(y => { m[y] = ""; }); (data || []).forEach(x => { if (x.path && x.signedUrl) m[x.path] = x.signedUrl; });
      setOnizleme(o => ({ ...o, ...m }));
    }).catch(() => { if (!iptal) setOnizleme(o => ({ ...o, ...Object.fromEntries(eksik.map(y => [y, ""])) })); });
    return () => { iptal = true; };
  }, [eskiYollar]);
  // Önizleme kutusu dosyanın kendi ölçüsünde çizilir (3:4 görsel 3:4 görünür); ölçü henüz okunmadıysa bu oran kullanılır
  const onizlemeOrani = form.icerik_turu === "story" || form.icerik_turu === "reels" ? "9 / 16" : form.icerik_turu === "post" && tumDosyalar[0]?.tur === "video" ? "9 / 16" : "4 / 5";
  const kapakVideo = useRef(null);
  // Seçilen dosyaların ölçüleri: kalite ve kırpılma uyarıları için (dosya → { en, boy, sure?, boyut })
  const [olcu, setOlcu] = useState(new Map());
  const olcuAnahtar = tumDosyalar.map(d => d.yol || (d.dosya && d.dosya.name + d.dosya.size) || "").join("|") + "|" + Object.keys(onizleme).length;
  useEffect(() => {
    let iptal = false;
    (async () => {
      const m = new Map();
      for (const d of tumDosyalar) {
        const anahtar = d.yol || (d.dosya && d.dosya.name + d.dosya.size);
        const kaynak = d.dosya || onizleme[d.yol];
        if (!kaynak) continue;
        try {
          if (d.tur === "video") { const b = await videoBilgisi(kaynak); if (b) m.set(anahtar, { ...b, boyut: d.dosya?.size || 0 }); }
          else { const i = await gorselAc(kaynak); m.set(anahtar, { en: i.naturalWidth, boy: i.naturalHeight, boyut: d.dosya?.size || 0 }); }
        } catch (e) { /* ölçü okunamadı */ }
      }
      if (!iptal) setOlcu(m);
    })();
    return () => { iptal = true; };
  }, [olcuAnahtar]);
  const olcuOf = (d) => olcu.get(d.yol || (d.dosya && d.dosya.name + d.dosya.size));
  const ilkOlcu = tumDosyalar[0] ? olcuOf(tumDosyalar[0]) : null;
  const kaydirmaOrani = form.icerik_turu === "carousel" && ilkOlcu ? ilkOlcu.en / ilkOlcu.boy : null;
  const uyarilar = [];
  tumDosyalar.forEach((d, i) => {
    const o = olcuOf(d); if (!o) return;
    const no = tumDosyalar.length > 1 ? `${i + 1}. dosya` : "Dosya";
    if (d.tur === "video") {
      const mbps = o.sure && o.boyut ? (o.boyut * 8 / o.sure / 1e6) : 0;
      const sinirMb = form.icerik_turu === "story" ? 100 : 300;
      if (o.en > 1920) uyarilar.push(`${no} ${o.en}×${o.boy}. Panel videoyu olduğu gibi gönderir, ama Instagram'ın panelden paylaşım sınırı 1920 piksel genişlik; reddedebilir.`);
      if (form.icerik_turu === "story" && o.sure > 60.5) uyarilar.push(`${no} ${Math.round(o.sure)} saniye. Instagram hikâyede en çok 60 saniye kabul eder; bu video paylaşılamaz. Kısaltın ya da Reels olarak planlayın.`);
      if (o.boyut > sinirMb * 1048576) uyarilar.push(`${no} ${mbYaz(o.boyut)}. Instagram'ın ${form.icerik_turu === "story" ? "hikâye" : "Reels"} videosu sınırı ${sinirMb} MB; reddedebilir.`);
      if (mbps > 25) uyarilar.push(`${no} ${mbps.toFixed(0)} Mbps. Instagram'ın sınırı 25 Mbps; reddedebilir ya da kendisi sıkıştırabilir.`);
      if ((form.icerik_turu === "reels" || form.icerik_turu === "story") && Math.abs(o.en / o.boy - 9 / 16) > 0.02) uyarilar.push(`${no} dikey 9:16 değil (${o.en}×${o.boy}); Instagram kenarlarını kırpar ya da siyah bant ekler.`);
      if (form.icerik_turu === "carousel" && kaydirmaOrani && Math.abs(o.en / o.boy - kaydirmaOrani) / kaydirmaOrani > 0.02) uyarilar.push(`${no} (video) ilk dosyayla aynı oranda değil; Instagram videoyu ilk dosyanın oranına göre kırpar. Videoyu ${kaydirmaOrani > 0.99 && kaydirmaOrani < 1.01 ? "kare" : "aynı oranda"} dışa aktarın.`);
    }
  });
  // Görsellere dokunulmaz; Instagram'ın olduğu gibi göstermeyeceği bir durum varsa önceden söylenir
  tumDosyalar.forEach((d, i) => {
    const o = olcuOf(d); if (d.tur !== "resim" || !o) return;
    const o0 = o.en / o.boy, no = tumDosyalar.length > 1 ? `${i + 1}. görsel` : "Görsel";
    if (form.icerik_turu === "story") { if (!oranAyniMi(o0, 9 / 16)) uyarilar.push(`${no} ${o.en}×${o.boy}, dikey 9:16 değil; Instagram hikâyede boşluk bırakabilir ya da kırpabilir. Tam ekran için 1080×1920 hazırlayın.`); return; }
    if (!oranUygunMu(o0)) uyarilar.push(`${no} ${o.en}×${o.boy}. Instagram, panelden paylaşımda ${o0 < 0.75 ? "3:4'ten uzun" : "1.91:1'den geniş"} görseli kabul etmiyor; bu haliyle planlanamaz. Tasarımı ${o0 < 0.75 ? "1080×1440" : "1080×566"} olarak dışa aktarın ya da Instagram uygulamasından elle paylaşın.`);
    else if (i > 0 && kaydirmaOrani && !oranAyniMi(o0, kaydirmaOrani)) uyarilar.push(`${no} ${o.en}×${o.boy}, ilk dosyayla aynı oranda değil; Instagram bunu ilk dosyaya göre kendisi kırpar. Kırpılmaması için hepsini aynı ölçüde hazırlayın.`);
  });
  // Alt metinler dosyaya bağlıdır (dosya → metin); sıra değişse ya da dosya çıkarılsa karışmaz
  const dosyaAnahtari = (d) => d.yol || (d.dosya && d.dosya.name + d.dosya.size);
  const altOf = (d) => form.altlar?.[dosyaAnahtari(d)] ?? d.alt ?? "";
  const [metinBekle, setMetinBekle] = useState("");
  const [oncekiMetin, setOncekiMetin] = useState(null); // "Geri al" için
  const metinOlustur = async () => {
    if (metinBekle) return;
    if (!client) return swalAlert("Önce müşteriyi seçin; metin o işletmeye göre yazılır.");
    if (!tumDosyalar.length) return swalAlert("Önce videoyu ya da görseli seçin.");
    const liste = tumDosyalar.map(d => ({ d, anahtar: dosyaAnahtari(d) }));
    setMetinBekle("Dosyaya bakılıyor…");
    try {
      const kareler = [];
      for (const [i, { d }] of liste.slice(0, 10).entries()) {
        const kaynak = d.dosya || onizleme[d.yol];
        if (!kaynak) throw new Error("Dosyanın önizlemesi henüz açılmadı, birkaç saniye sonra deneyin.");
        const no = liste.length > 1 ? `${i + 1}. dosya` : "";
        if (d.tur === "video") (await videoKareleri(kaynak, liste.length > 1 ? 1 : 10)).forEach(k => kareler.push({ veri: k.veri, etiket: `${no || "Video"}, ${k.saniye}. saniye` }));
        else { const g = await gorselAc(kaynak); kareler.push({ veri: kucukKopya(g, g.naturalWidth, g.naturalHeight), etiket: no || "Görsel" }); }
      }
      let ses = null;
      if (liste.length === 1 && liste[0].d.tur === "video") { setMetinBekle("Ses dinleniyor…"); ses = await videoSesi(liste[0].d.dosya || onizleme[liste[0].d.yol]); }
      setMetinBekle("Yazılıyor…");
      const oncekiler = [...new Set(planlar.filter(p => p.client_id === client.id && p.id !== form.id && (p.aciklama || "").trim()).sort((a, b) => b.zaman.localeCompare(a.zaman)).map(p => p.aciklama.trim()))].slice(0, 5);
      const r = await panelFetch("/.netlify/functions/yapay-zeka", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ islem: "paylasim-metni", kareler, ses, adet: Math.min(10, liste.length), musteriAd: client.name, sektor: client.category || "", konum: [client.district, client.city].filter(Boolean).join(" / "), bilgi: client.description || "", tur: turAdi(form.icerik_turu), gun: tarih.toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" }), not: form.aciklama || "", oncekiler }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.aciklama) throw new Error(j.error || `Sunucu yanıt vermedi (${r.status}).`);
      setOncekiMetin({ aciklama: form.aciklama || "", altlar: form.altlar });
      setForm(f => f && ({ ...f, aciklama: j.aciklama, altlar: { ...f.altlar, ...Object.fromEntries(liste.map(({ anahtar }, i) => [anahtar, j.altMetinler?.[i] || ""])) } }));
    } catch (e) { swalAlert("Metin oluşturulamadı: " + e.message); }
    setMetinBekle("");
  };
  useEffect(() => {
    setVideoSure(0);
    if (!ilkVideo) { setVideoAdres(""); return; }
    if (ilkVideo.dosya) { const u = URL.createObjectURL(ilkVideo.dosya); setVideoAdres(u); return () => URL.revokeObjectURL(u); }
    let iptal = false;
    supabase.storage.from("planlayici").createSignedUrl(ilkVideo.yol, 3600).then(({ data }) => { if (!iptal) setVideoAdres(data?.signedUrl || ""); }).catch(() => {});
    return () => { iptal = true; };
  }, [ilkVideo?.dosya, ilkVideo?.yol]);
  useEffect(() => {
    if (form.kapakDosya) { const u = URL.createObjectURL(form.kapakDosya); setKapakOnizleme(u); return () => URL.revokeObjectURL(u); }
    if (!form.kapakYol) { setKapakOnizleme(""); return; }
    let iptal = false;
    supabase.storage.from("planlayici").createSignedUrl(form.kapakYol, 3600).then(({ data }) => { if (!iptal) setKapakOnizleme(data?.signedUrl || ""); }).catch(() => {});
    return () => { iptal = true; };
  }, [form.kapakDosya, form.kapakYol]);
  // Kare seçilirken video o saniyede durur
  useEffect(() => { const v = kapakVideo.current; if (v && form.kapakTur === "kare" && Math.abs(v.currentTime - form.kapakMs / 1000) > 0.05) { try { v.currentTime = form.kapakMs / 1000; } catch (e) { /* video hazır değil */ } } }, [form.kapakMs, form.kapakTur, videoAdres, videoSure]);
  const sureYaz = (ms) => { const sn = Math.floor(ms / 1000); return `${Math.floor(sn / 60)}:${ikiHane(sn % 60)}`; };

  const dosyaSec = (e) => {
    const yeni = [...e.target.files];
    e.target.value = "";
    setForm(f => ({ ...f, yeniDosyalar: f.icerik_turu === "carousel" ? [...f.yeniDosyalar, ...yeni].slice(0, Math.max(0, 20 - (f.dosyalar || []).length)) : yeni.slice(0, 1), dosyalar: f.icerik_turu === "carousel" ? f.dosyalar : [] }));
  };
  const cikar = (i) => {
    const eskiSayi = (form.dosyalar || []).length;
    if (i < eskiSayi) setForm(f => ({ ...f, dosyalar: f.dosyalar.filter((_, j) => j !== i) }));
    else setForm(f => ({ ...f, yeniDosyalar: f.yeniDosyalar.filter((_, j) => j !== i - eskiSayi) }));
  };

  const kaydet = async () => {
    if (!form.client_id) return swalAlert("Lütfen müşteri seçin");
    if (!form.gun || !form.saat) return swalAlert("Lütfen tarih ve saat seçin");
    if (tarih.getTime() < Date.now() - 60000) return swalAlert("Lütfen ileri bir tarih ve saat seçin");
    const n = tumDosyalar.length;
    if (!n) return swalAlert("Lütfen paylaşılacak dosyayı seçin");
    if (form.icerik_turu === "carousel" && n < 2) return swalAlert("Kaydırmalı paylaşım için en az 2 dosya seçin");
    if (form.icerik_turu === "reels" && tumDosyalar[0].tur !== "video") return swalAlert("Reels için video seçin");
    const buyuk = form.yeniDosyalar.find(f => f.size > 1024 * 1024 * 1024);
    if (buyuk) return swalAlert(`${buyuk.name} 1 GB'tan büyük; Instagram kabul etmez.`);
    if (!igBag[form.client_id]?.ig_user_id && !(await swalConfirm(`${client?.name} için Instagram hesabı henüz bağlı değil. Yine de planlansın mı? (Paylaşım saatine kadar "Instagram hesapları" sekmesinden bağlayın.)`))) return;
    if (h && h.kalan <= 0 && !(await swalConfirm(`${client?.name} müşterisinin ${AYLAR[tarih.getMonth()]} ayı ${turAdi(form.icerik_turu)} hakkı dolu (hak ${h.hak}, paylaşılan ${h.paylasilan}, planlanan ${h.planlanan}). Yine de planlansın mı?`))) return;

    // Hikâye videosu 60 sn'yi ya da 100 MB'ı geçerse Instagram paylaşım saatinde reddediyor (24.12.2026, Ayaz'ın 3 hikâyesi)
    if (form.icerik_turu === "story") {
      const o = tumDosyalar[0]?.tur === "video" ? olcuOf(tumDosyalar[0]) : null;
      const sorun = o && [o.sure > 60.5 && `${Math.round(o.sure)} saniye (sınır 60)`, o.boyut > 100 * 1048576 && `${mbYaz(o.boyut)} (sınır 100 MB)`].filter(Boolean).join(", ");
      if (sorun && !(await swalConfirm(`Bu video ${sorun}. Instagram hikâyede büyük olasılıkla kabul etmeyecek ve paylaşım çıkmayacak.\n\nYine de planlansın mı?`))) return;
    }

    // Instagram'ın olduğu gibi paylaşamayacağı görsel sessizce değiştirilmez: ya durdurulur ya sorulur
    if (form.icerik_turu === "post" || form.icerik_turu === "carousel") {
      const oranlar = [];
      for (const d of tumDosyalar) {
        let o = olcuOf(d);
        if (!o && d.dosya && d.tur === "resim") { try { const g = await gorselAc(d.dosya); o = { en: g.naturalWidth, boy: g.naturalHeight }; } catch (e) { return swalAlert(`${d.ad} açılamadı. Görseli JPEG ya da PNG olarak yükleyin.`); } }
        oranlar.push(o ? o.en / o.boy : null);
      }
      const resimNo = (kosul) => tumDosyalar.map((d, i) => d.tur === "resim" && oranlar[i] && kosul(oranlar[i], i) ? i + 1 : 0).filter(Boolean);
      const olmaz = resimNo(o => !oranUygunMu(o));
      if (olmaz.length) return swalAlert(`${n > 1 ? `${olmaz.join(", ")}. görselin` : "Görselin"} oranını Instagram panelden paylaşımda kabul etmiyor. Tasarımınız değiştirilmesin diye planlanmadı. Dikey tasarımı 1080×1440 (3:4) olarak dışa aktarıp yeniden yükleyin.`);
      const farkli = oranlar[0] ? resimNo((o, i) => i > 0 && !oranAyniMi(o, oranlar[0])) : [];
      if (farkli.length && !(await swalConfirm(`${farkli.join(", ")}. görsel ilk dosyayla aynı oranda değil; Instagram bunları ilk dosyaya göre kendisi kırpar. Yine de planlansın mı?`))) return;
    }

    setKaydediyor(true);
    try {
      const yuklenen = [];
      // Görseller olduğu gibi yüklenir; yalnız gerekirse biçimi JPEG'e çevrilir
      const hazir = [];
      for (let i = 0; i < form.yeniDosyalar.length; i++) {
        const f0 = form.yeniDosyalar[i];
        if (!f0.type.startsWith("image/")) { hazir.push(f0); continue; }
        setYukleme({ sira: i + 1, toplam: form.yeniDosyalar.length, ad: `${f0.name} hazırlanıyor`, yuzde: 0, yuklenen: 0, boyut: f0.size, genelYuzde: 0 });
        try { hazir.push(await gorselHazirla(f0)); }
        catch (e) { throw new Error(`${f0.name} hazırlanamadı: ${e.message}`); }
      }
      const toplamBoyut = hazir.reduce((t, f) => t + f.size, 0);
      let bitenBoyut = 0;
      for (let i = 0; i < hazir.length; i++) {
        const f = hazir[i];
        const yol = `${form.client_id}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${guvenliAd(f.name)}`;
        setYukleme({ sira: i + 1, toplam: hazir.length, ad: f.name, yuzde: 0, yuklenen: 0, boyut: f.size, genelYuzde: Math.round(bitenBoyut / Math.max(1, toplamBoyut) * 100) });
        try {
          await depoyaYukleIlerlemeli("planlayici", yol, f, (oran, yuklenenB) => setYukleme(y => y && ({ ...y, yuzde: Math.round(oran * 100), yuklenen: yuklenenB, genelYuzde: Math.round((bitenBoyut + yuklenenB) / Math.max(1, toplamBoyut) * 100) })));
        } catch (e) { throw new Error(`${f.name} yüklenemedi: ${e.message}`); }
        bitenBoyut += f.size;
        const alt = altOf({ dosya: form.yeniDosyalar[i] }).trim();
        yuklenen.push({ yol, tur: f.type.startsWith("video") ? "video" : "resim", ad: f.name, ...(alt ? { alt } : {}) });
      }
      setYukleme(null);
      // Kapak: yalnız videoda (Reels / videolu post). Fotoğraf JPEG'e çevrilip depoya konur; kare seçildiyse saniyesi yazılır.
      const hepsi = [...(form.dosyalar || []).map(({ alt, ...d }) => { const a = altOf({ ...d, alt }).trim(); return a ? { ...d, alt: a } : d; }), ...yuklenen].map(({ kapak, kapak_ms, ...d }) => d);
      if (kapakOlur && hepsi[0]) {
        if (form.kapakTur === "foto" && form.kapakDosya) {
          const jpeg = await gorselHazirla(form.kapakDosya) /* kapağa da dokunulmaz */;
          const yol = `${form.client_id}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-kapak.jpg`;
          const { error: ke } = await supabase.storage.from("planlayici").upload(yol, jpeg, { contentType: "image/jpeg" });
          if (ke) throw new Error("Kapak fotoğrafı yüklenemedi: " + ke.message);
          hepsi[0] = { ...hepsi[0], kapak: yol };
        } else if (form.kapakTur === "foto" && form.kapakYol) hepsi[0] = { ...hepsi[0], kapak: form.kapakYol };
        else if (form.kapakTur === "kare" && form.kapakMs > 0) hepsi[0] = { ...hepsi[0], kapak_ms: Math.round(form.kapakMs) };
      }
      const kayit = {
        client_id: form.client_id, icerik_turu: form.icerik_turu, aciklama: form.icerik_turu === "story" ? "" : (form.aciklama || ""),
        dosyalar: hepsi, zaman: tarih.toISOString(), durum: "bekliyor", hata: null, meta: {}, updated_at: new Date().toISOString(),
        // Birden fazla hesabı olan müşteride seçilen hesap kaydedilir (tek hesapta sütuna dokunulmaz)
        ...(hesaplar.length > 1 ? { ig_user_id: hesaplar.find(h => h.id === form.ig_user_id)?.id || hesaplar[0].id } : {}),
      };
      const sorgu = form.id
        ? supabase.from("planli_paylasimlar").update(kayit).eq("id", form.id)
        : supabase.from("planli_paylasimlar").insert({ ...kayit, olusturan_id: currentStaff?.id || null, olusturan_ad: currentStaff?.name || null });
      const { error } = await sorgu;
      if (error) throw new Error(error.message);
      onKaydedildi();
    } catch (e) {
      setYukleme(null);
      swalAlert("Kaydedilemedi: " + e.message);
    }
    setKaydediyor(false);
  };

  return <Modal title={form.id ? "Planlı paylaşımı düzenle" : "Yeni paylaşım planla"} onClose={() => !kaydediyor && setForm(null)} width={560}>
    <FormField label="Müşteri"><Select value={form.client_id} onChange={e => setForm(f => ({ ...f, client_id: e.target.value, ig_user_id: "" }))}><option value="">Seçin</option>{musteriler.map(c => { const l = musteriHesaplari(igBag[c.id]); return <option key={c.id} value={c.id}>{c.name}{l.length ? ` (${l.map(h => "@" + (h.kullanici || h.id)).join(", ")})` : ""}</option>; })}</Select></FormField>
    {hesaplar.length > 1 && <FormField label="Instagram hesabı">
      <Select value={hesaplar.find(h => h.id === form.ig_user_id)?.id || hesaplar[0].id} onChange={e => setForm(f => ({ ...f, ig_user_id: e.target.value }))}>
        {hesaplar.map(h => <option key={h.id} value={h.id}>@{h.kullanici || h.id}{h.birincil ? " (birincil)" : ""}</option>)}
      </Select>
    </FormField>}
    {yogun && <div style={{ fontSize: 12.5, padding: "9px 12px", borderRadius: 9, marginBottom: 14, background: T.bgInput, color: T.textPrimary }}>🕒 Takipçileri en aktif: <b>{yogun.metin}</b> <span style={{ color: T.textMuted }}>· son {aktifV.gun} gün</span></div>}
    <FormField label="İçerik türü">
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {TURLER.map(t => <Btn key={t.id} variant={form.icerik_turu === t.id ? "primary" : "ghost"} onClick={() => setForm(f => ({ ...f, icerik_turu: t.id, yeniDosyalar: t.id === "carousel" ? f.yeniDosyalar : f.yeniDosyalar.slice(0, 1), dosyalar: t.id === "carousel" ? f.dosyalar : (f.dosyalar || []).slice(0, 1) }))}>{t.ikon} {t.label}</Btn>)}
      </div>
    </FormField>
    {h && <div style={{ fontSize: 12, padding: "8px 12px", borderRadius: 9, marginBottom: 14, background: h.kalan > 0 ? (T.greenDim || "rgba(45,190,108,.12)") : (T.redDim || "rgba(229,72,77,.12)"), color: h.kalan > 0 ? T.greenText : T.redText }}>
      {AYLAR[tarih.getMonth()]} ayı {turAdi(form.icerik_turu)} hakkı: {h.hak} · paylaşılan {h.paylasilan} · planlanan {h.planlanan} · <b>kalan {h.kalan}</b>{h.hak === 0 ? " (anlaşmada bu tür yok)" : ""}
    </div>}
    <FormField label={form.icerik_turu === "carousel" ? "Dosyalar (2–20 görsel ya da video, sırayla)" : form.icerik_turu === "reels" ? "Video (dikey 9:16, en çok 15 dk)" : form.icerik_turu === "story" ? "Görsel ya da video (dikey 9:16, video en çok 60 sn)" : "Görsel ya da video"}>
      <input type="file" accept={kabul} multiple={form.icerik_turu === "carousel"} onChange={dosyaSec} style={{ fontSize: 12.5, color: T.textSecondary }} />
      {tumDosyalar.length > 0 && <div style={{ marginTop: 10, display: "grid", gridTemplateColumns: tumDosyalar.length > 1 ? "repeat(auto-fill, minmax(104px, 1fr))" : "minmax(0, 190px)", gap: 8 }}>{tumDosyalar.map((d, i) => { const u = d.dosya ? yerelAdres(d.dosya) : onizleme[d.yol]; return <div key={d.yol || i} style={{ position: "relative", borderRadius: 10, overflow: "hidden", background: "#000", border: `1px solid ${T.border}`, aspectRatio: (o => o ? `${o.en} / ${o.boy}` : onizlemeOrani)(olcuOf(d)) }}>
        {u ? (d.tur === "video"
          ? <video src={u + (d.dosya ? "" : "#t=0.1")} muted playsInline controls={tumDosyalar.length === 1} preload="metadata" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
          : <img src={u} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />)
          : <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: "#bbb", padding: 6, textAlign: "center" }}>{d.eski && onizleme[d.yol] === "" ? "Önizleme açılamadı" : "Yükleniyor…"}</div>}
        {tumDosyalar.length > 1 && <span style={{ position: "absolute", top: 5, left: 5, fontSize: 11, fontWeight: 800, color: "#fff", background: "rgba(0,0,0,.6)", borderRadius: 7, padding: "2px 7px" }}>{i + 1}</span>}
        {d.tur === "video" && tumDosyalar.length > 1 && <span style={{ position: "absolute", bottom: 5, left: 5, fontSize: 10.5, color: "#fff", background: "rgba(0,0,0,.6)", borderRadius: 7, padding: "2px 6px" }}>video</span>}
        <button type="button" onClick={() => cikar(i)} title={d.ad} style={{ position: "absolute", top: 5, right: 5, border: "none", borderRadius: 8, background: "rgba(0,0,0,.65)", color: "#fff", width: 24, height: 24, cursor: "pointer", fontSize: 12 }}>✕</button>
      </div>; })}</div>}
      {tumDosyalar.some(d => d.dosya && d.tur === "resim") && <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 6 }}>Görseller tasarladığınız gibi paylaşılır: panel kırpmaz, boşluk eklemez. PNG dosyalar yalnızca Instagram'ın istediği JPEG biçimine çevrilir.</div>}
      {uyarilar.length > 0 && <div style={{ fontSize: 11.5, marginTop: 8, padding: "8px 11px", borderRadius: 9, background: T.amberDim || "rgba(245,166,35,.12)", color: T.textPrimary, lineHeight: 1.55 }}>
        <b>Paylaşmadan önce bilin</b>{uyarilar.map((u, i) => <div key={i}>• {u}</div>)}
        {tumDosyalar.some(d => d.tur === "video") && <div style={{ color: T.textMuted, marginTop: 4 }}>En iyi sonuç için video ayarı: 1080×1920 (Reels/hikâye) ya da 1080×1350 (kaydırmalı), H.264, 30 fps, 10–16 Mbps, ses AAC 48 kHz.</div>}
      </div>}
      {tumDosyalar.length > 0 && <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 6 }}>{tumDosyalar.length === 1 ? `${tumDosyalar[0].ad}${tumDosyalar[0].dosya ? ` · ${(tumDosyalar[0].dosya.size / 1048576).toFixed(1)} MB` : ""}` : `${tumDosyalar.length} dosya · numaralar paylaşım sırasıdır`}</div>}
    </FormField>
    {kapakOlur && <FormField label="Kapak fotoğrafı">
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
        {[["", "Instagram seçsin"], ["kare", "Videodan kare seç"], ["foto", "Fotoğraf yükle"]].map(([k, l]) => <Btn key={k || "oto"} variant={form.kapakTur === k ? "primary" : "ghost"} onClick={() => setForm(f => ({ ...f, kapakTur: k }))}>{l}</Btn>)}
      </div>
      {form.kapakTur === "" && <div style={{ fontSize: 11.5, color: T.textMuted }}>Kapak seçilmezse Instagram videonun ilk karesini kullanır.</div>}
      {form.kapakTur === "kare" && <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ width: 135, aspectRatio: "9 / 16", borderRadius: 10, overflow: "hidden", background: "#000", flexShrink: 0 }}>
          {videoAdres && <video ref={kapakVideo} src={videoAdres} muted playsInline preload="auto" onLoadedMetadata={e => setVideoSure(e.target.duration || 0)} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />}
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 12, color: T.textPrimary, marginBottom: 6 }}>Kapak karesi: <b>{sureYaz(form.kapakMs)}</b>{videoSure ? ` / ${sureYaz(videoSure * 1000)}` : ""}</div>
          <input type="range" min={0} max={Math.max(1, Math.floor(videoSure * 1000))} step={100} value={Math.min(form.kapakMs, Math.max(1, Math.floor(videoSure * 1000)))} disabled={!videoSure} onChange={e => setForm(f => ({ ...f, kapakMs: Number(e.target.value) }))} style={{ width: "100%" }} />
          <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 6 }}>{videoSure ? "Çubuğu kaydırın; soldaki görüntü kapak olur." : "Video yükleniyor…"}</div>
        </div>
      </div>}
      {form.kapakTur === "foto" && <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ width: 135, aspectRatio: "9 / 16", borderRadius: 10, overflow: "hidden", background: T.bgInput, border: `1px solid ${T.border}`, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          {kapakOnizleme ? <img src={kapakOnizleme} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : <span style={{ fontSize: 11, color: T.textMuted, padding: 8, textAlign: "center" }}>Kapak seçilmedi</span>}
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { const d = e.target.files?.[0]; e.target.value = ""; if (d) setForm(f => ({ ...f, kapakDosya: d })); }} style={{ fontSize: 12.5, color: T.textSecondary }} />
          <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 6 }}>Dikey 9:16 (1080×1920) fotoğraf en iyi sonucu verir. Profil ızgarasında ortası görünür; yazıyı ortada tutun.</div>
          {(form.kapakDosya || form.kapakYol) && <div style={{ marginTop: 8 }}><Btn onClick={() => setForm(f => ({ ...f, kapakDosya: null, kapakYol: "" }))} style={{ fontSize: 11, padding: "4px 9px" }}>Kapağı kaldır</Btn></div>}
        </div>
      </div>}
    </FormField>}
    {form.icerik_turu !== "story" && <>
      <FormField label="Açıklama ve etiketler">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
          <Btn variant="primary" onClick={metinOlustur} disabled={!!metinBekle || !tumDosyalar.length || kaydediyor}>{metinBekle || "✨ Açıklama ve alt metin oluştur"}</Btn>
          {oncekiMetin && !metinBekle && <Btn onClick={() => { setForm(f => ({ ...f, ...oncekiMetin })); setOncekiMetin(null); }}>Geri al</Btn>}
        </div>
        <div role="status" style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 8 }}>{!tumDosyalar.length ? "Önce videoyu ya da görseli seçin." : metinBekle ? "15-30 saniye sürebilir." : "Videoyu izler, sesini dinler ve bu müşterinin önceki açıklamalarının tarzında yazar. Kutuya konuyu ya da bir not yazarsanız onu esas alır. Planlamadan önce okuyun."}</div>
        <Textarea value={form.aciklama} onChange={e => setForm(f => ({ ...f, aciklama: e.target.value }))} placeholder="Paylaşım metni, #etiketler" minHeight={130} />
      </FormField>
      {tumDosyalar.length > 0 && <FormField label="Alt metin (görme engelliler için)">
        {tumDosyalar.map((d, i) => <div key={dosyaAnahtari(d) || i} style={{ marginBottom: 6 }}>
          {tumDosyalar.length > 1 && <div style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 3 }}>{i + 1}. dosya</div>}
          <Textarea value={altOf(d)} onChange={e => { const v = e.target.value; setForm(f => ({ ...f, altlar: { ...f.altlar, [dosyaAnahtari(d)]: v } })); }} placeholder="Görüntüde ne olduğunu anlatan kısa cümle" minHeight={52} />
        </div>)}
        {tumDosyalar.some(d => d.tur === "video") && <div style={{ fontSize: 11.5, color: T.textMuted }}>Instagram videolarda alt metni panelden almıyor; burada kayıtlı kalır. Görsellerde paylaşımla birlikte gönderilir.</div>}
      </FormField>}
    </>}
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
      <FormField label="Tarih"><Input type="date" value={form.gun} onChange={e => setForm(f => ({ ...f, gun: e.target.value }))} /></FormField>
      <FormField label="Saat"><Input type="time" value={form.saat} onChange={e => setForm(f => ({ ...f, saat: e.target.value }))} /></FormField>
    </div>
    {yogun && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
      <span style={{ fontSize: 11.5, color: T.textMuted }}>Aktif saatler:</span>
      {[`${ikiHane((yogun.saatler[0] + 23) % 24)}:30`, ...yogun.saatler.map(s => `${ikiHane(s)}:00`)].map(s => <Btn key={s} variant={form.saat === s ? "primary" : "ghost"} onClick={() => setForm(f => ({ ...f, saat: s }))} style={{ fontSize: 11.5, padding: "4px 10px" }}>{s}</Btn>)}
    </div>}
    {client && <IzlenmeKontrol form={form} olculer={tumDosyalar.map(olcuOf)} yogun={yogun} />}
    <div style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 6 }}>Paylaşım seçilen saatten sonraki 5 dakika içinde gönderilir. Paylaşılınca müşterinin aylık hakkından 1 {turAdi(form.icerik_turu)} düşer.</div>
    {yukleme && <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 10, background: T.bgInput }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: T.textPrimary, marginBottom: 6 }}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginRight: 10 }}>{yukleme.toplam > 1 ? `${yukleme.sira}/${yukleme.toplam} · ` : ""}{yukleme.ad}</span>
        <b style={{ flexShrink: 0 }}>%{yukleme.yuzde}</b>
      </div>
      <div style={{ height: 8, borderRadius: 6, background: T.border, overflow: "hidden" }}><div style={{ width: `${yukleme.yuzde}%`, height: "100%", background: T.amber, transition: "width .2s" }} /></div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: T.textMuted, marginTop: 4 }}>
        <span>{mbYaz(yukleme.yuklenen)} / {mbYaz(yukleme.boyut)}</span>
        {yukleme.toplam > 1 && <span>Toplam %{yukleme.genelYuzde}</span>}
      </div>
    </div>}
    <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
      <Btn onClick={() => setForm(null)} disabled={kaydediyor}>Vazgeç</Btn>
      <Btn variant="primary" onClick={kaydet} disabled={kaydediyor || !!metinBekle}>{kaydediyor ? (yukleme ? `Yükleniyor… %${yukleme.yuzde}` : "Kaydediliyor…") : (form.id ? "Kaydet" : "Planla")}</Btn>
    </div>
  </Modal>;
}

// ─────────────────────────────────────────────
// Görsel Stüdyosu (menüdeki AI Stüdyo sayfası): Nano Banana (Gemini), ChatGPT (OpenAI),
// Higgsfield Soul (görsel) ve Kling (görselden video). Logo / fotoğraf yüklenip referans verilir,
// üretilen görsel canlandırılabilir; sonuçlar müşterinin Medya'sına kaydedilir (client-media deposu).
// ─────────────────────────────────────────────
const SAGLAYICI_IPUCU = {
  gemini: "Nano Banana: hızlı ve ucuz. Yüklediğiniz logo ve fotoğrafları görselin içine alır, düzenler.",
  openai: "ChatGPT görseli: kompozisyon ve metin kurgusu güçlü; 15-60 sn sürebilir. Referans görsel kullanmaz.",
  higgsfield_soul: "Higgsfield Soul: moda ve yaşam tarzı görsellerinde çok gerçekçi; 1-3 dk. İlk referansı stil ipucu olarak kullanır.",
  higgsfield_kling: "Higgsfield Kling: seçili görseli 5 ya da 10 saniyelik videoya çevirir (canlandırma); 2-6 dk.",
  gemini_video: "Google video (Gemini Omni): yazıdan ya da yüklediğiniz görsellerden 3-15 saniyelik sesli video; 1-3 dk. 10 sn klip yaklaşık 0,70 $ (720p).",
};
const MUSTERI_DEPO = "client-media";
const boyutYaz = (b) => b ? (b / 1048576).toFixed(2) + " MB" : "";

// AI Stüdyo sayfası: müşteri seçilir; görsel/video üretimi ve içerik asistanı o müşteri için çalışır
export function StudyoPage({ clients, setClients, currentStaff, Asistan }) {
  const [id, setId] = useState("");
  const [bolum, setBolum] = useState("uretim");
  const client = (clients || []).find(c => c.id === id);
  return <div style={{ maxWidth: 1000 }}>
    <FormField label="Müşteri"><Select value={id} onChange={e => setId(e.target.value)}><option value="">Müşteri seçin</option>{(clients || []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></FormField>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
      {[["uretim", "🎨 Görsel ve video"], ["asistan", "✨ Asistan"]].map(([k, l]) => <Btn key={k} variant={bolum === k ? "primary" : "ghost"} onClick={() => setBolum(k)}>{l}</Btn>)}
    </div>
    {client ? <>{/* İkisi de açık kalır: bölüm değiştirince yazışma ve üretim kaybolmaz */}
      <div style={{ display: bolum === "uretim" ? "block" : "none" }}><GorselStudyosu key={client.id} client={client} currentStaff={currentStaff} setClients={setClients} /></div>
      <div style={{ display: bolum === "asistan" ? "block" : "none" }}><Asistan key={client.id} client={client} /></div>
    </> : <div style={{ fontSize: 13.5, color: T.textMuted, padding: 16, background: T.bgInput, borderRadius: 12 }}>Önce müşteriyi seçin. Ürettiğiniz görsel ve videolar o müşterinin medyasına kaydedilir, asistan o müşteri için yazar.</div>}
  </div>;
}

// Müşteri kartı → Paylaşımlar. Üç kaynak birleşir, aynı paylaşım iki kez görünmez:
//   1) planlayıcıdan çıkanlar (bütün geçmiş)
//   2) bu ay doğrudan Instagram'dan paylaşılanlar (Instagram'ın kendi listesinden)
//   3) bu ay görevlerde "paylaşıldı" diye işaretlenenler: yalnız Instagram'dan görülemeyenler (hikaye, başka platform, hesabı bağlı olmayan müşteri)
const igPaylasimBellek = new Map(); // client_id → { zaman, veri }
const DIS_PLATFORM = { instagram: "Instagram", ig: "Instagram", facebook: "Facebook", fb: "Facebook", tiktok: "TikTok", tt: "TikTok", youtube: "YouTube", yt: "YouTube" };
export function PlanlayiciPaylasimlari({ client }) {
  const [planli, setListe] = useState(null);
  const [ig, setIg] = useState(null); // null: sorgulanıyor
  const [hata, setHata] = useState("");
  const [bag, setBag] = useState(null);
  const [adet, setAdet] = useState(20);
  const [resim, setResim] = useState({}); // depo yolu → bağlantı ("" = açılamadı)
  useEffect(() => {
    let iptal = false;
    const al = async () => {
      const { data, error } = await supabase.from("planli_paylasimlar").select("id,ig_user_id,icerik_turu,aciklama,dosyalar,zaman,paylasildi_at,baglanti,ig_medya_id,meta")
        .eq("client_id", client.id).eq("durum", "paylasildi").order("zaman", { ascending: false }).limit(1000);
      if (iptal) return;
      if (error) { setHata(error.message); return; }
      setHata(""); setListe(data || []);
    };
    al(); const t = setInterval(al, 60000);
    supabase.from("clients").select("id,ig_user_id,ig_kullanici_adi,ig_ek_hesaplar").eq("id", client.id).maybeSingle().then(({ data }) => { if (!iptal) setBag(data || null); });
    (async () => {
      const b = igPaylasimBellek.get(client.id);
      if (b && Date.now() - b.zaman < 5 * 60000) { setIg(b.veri); return; }
      const ayBasi = new Date(); ayBasi.setDate(1); ayBasi.setHours(0, 0, 0, 0);
      try {
        const r = await panelFetch(`/.netlify/functions/planlayici?islem=paylasimlar&client=${client.id}&bas=${encodeURIComponent(ayBasi.toISOString())}`);
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || r.status);
        if (!j.hatalar?.length) igPaylasimBellek.set(client.id, { zaman: Date.now(), veri: j });
        if (!iptal) setIg(j);
      } catch (e) { if (!iptal) setIg({ bagli: true, paylasimlar: [], hatalar: [String(e.message || e)] }); }
    })();
    return () => { iptal = true; clearInterval(t); };
  }, [client.id]);
  const liste = useMemo(() => {
    if (!planli) return null;
    const an = (z) => new Date(z).getTime(), dis = ig?.paylasimlar || [], eslesen = new Set();
    const cikan = planli.map(p => {
      const z = p.paylasildi_at || p.zaman;
      const e = dis.find(x => !eslesen.has(x.id) && ((p.ig_medya_id && String(p.ig_medya_id) === String(x.id)) || (p.baglanti && p.baglanti === x.baglanti)))
        || (!p.ig_medya_id && dis.find(x => !eslesen.has(x.id) && x.tur === p.icerik_turu && Math.abs(an(x.zaman) - an(z)) < 10 * 60000));
      if (e) eslesen.add(e.id);
      return { ...p, z, igResim: e?.resim || "", baglanti: p.baglanti || e?.baglanti || null };
    });
    const disaridan = dis.filter(x => !eslesen.has(x.id)).map(x => ({ id: "ig" + x.id, z: x.zaman, icerik_turu: x.tur, aciklama: x.aciklama, baglanti: x.baglanti, ig_user_id: x.hesap, igResim: x.resim || "", kaynak: "Instagram'dan paylaşıldı" }));
    const buAy = ayAnahtari(new Date());
    const isaretli = !ig ? [] : (client.publishesList || []).filter(k => {
      if (!k.publishedAt || ayAnahtari(k.publishedAt) !== buAy) return false;
      const insta = DIS_PLATFORM[k.platform] === "Instagram";
      if (insta && ig.bagli && k.contentType !== "story") return false; // Instagram listesinde zaten var
      return !(insta && planli.some(p => String(p.meta?.publish_kayit) === String(k.id) || (p.icerik_turu === k.contentType && Math.abs(an(p.paylasildi_at || p.zaman) - an(k.publishedAt)) < 2 * 60000)));
    }).map(k => ({ id: "k" + k.id, z: k.publishedAt, icerik_turu: k.contentType, adet: k.quantity || 1, kaynak: `Görevde "paylaşıldı" işaretlendi`, platform: DIS_PLATFORM[k.platform] === "Instagram" ? "" : DIS_PLATFORM[k.platform] || k.platform }));
    return [...cikan, ...disaridan, ...isaretli].sort((a, b) => an(b.z) - an(a.z));
  }, [planli, ig, client.publishesList]);
  const gorunen = (liste || []).slice(0, adet);
  const resimYolu = (p) => { const d = (p.dosyalar || [])[0]; return d ? d.kapak || (d.tur === "video" ? "" : d.yol) || "" : ""; };
  const yollar = [...new Set(gorunen.map(resimYolu).filter(Boolean))].join("|");
  useEffect(() => {
    const eksik = yollar.split("|").filter(y => y && resim[y] === undefined);
    if (!eksik.length) return;
    let iptal = false;
    supabase.storage.from("planlayici").createSignedUrls(eksik, 3600).then(({ data }) => {
      if (iptal) return;
      const m = Object.fromEntries(eksik.map(y => [y, ""])); (data || []).forEach(x => { if (x.path && x.signedUrl) m[x.path] = x.signedUrl; });
      setResim(o => ({ ...o, ...m }));
    }).catch(() => {});
    return () => { iptal = true; };
  }, [yollar]);

  if (hata) return <div style={{ fontSize: 13, color: T.redText, padding: 14 }}>Paylaşımlar okunamadı: {hata}</div>;
  if (!liste) return <div style={{ fontSize: 13, color: T.textMuted, padding: 14 }}>Yükleniyor…</div>;
  const uyari = ig?.hatalar?.length ? <div style={{ fontSize: 12.5, color: T.amberText, background: T.amberDim, borderRadius: 8, padding: "8px 12px", marginBottom: 10 }}>Instagram'dan doğrudan paylaşılanlar alınamadı: {ig.hatalar.join(" · ")}</div>
    : ig && !ig.bagli ? <div style={{ fontSize: 12.5, color: T.textMuted, background: T.bgInput, borderRadius: 8, padding: "8px 12px", marginBottom: 10 }}>Bu müşterinin Instagram hesabı bağlı değil; planlayıcı dışında paylaşılanlar görünmez.</div>
    : !ig ? <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 6 }}>Instagram'daki paylaşımlar alınıyor…</div> : null;
  if (!liste.length) return <div>{uyari}{ig && <div style={{ textAlign: "center", padding: "30px 0", color: T.textMuted, fontSize: 13 }}>Bu ay paylaşım yok.</div>}</div>;
  const ayAdi = (z) => { const d = new Date(z); return `${AYLAR[d.getMonth()]} ${d.getFullYear()}`; };
  const cokHesap = musteriHesaplari(bag).length > 1;
  let sonAy = "";
  return <div>
    {uyari}
    {gorunen.map(p => {
      const z = p.z, d = new Date(z), ay = ayAdi(z), yeniAy = ay !== sonAy; sonAy = ay;
      const tur = TURLER.find(t => t.id === p.icerik_turu), src = resim[resimYolu(p)] || p.igResim;
      return <div key={p.id}>
        {yeniAy && <div style={{ fontSize: 12.5, fontWeight: 700, color: T.textSecondary, margin: "14px 0 8px" }}>{ay} · {liste.filter(x => ayAdi(x.z) === ay).reduce((t, x) => t + (x.adet || 1), 0)} paylaşım</div>}
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 14px", marginBottom: 8, background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: 10, flexWrap: "wrap" }}>
          <div style={{ width: 44, height: 56, borderRadius: 8, background: T.bgInput, overflow: "hidden", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>
            {src ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.visibility = "hidden"; }} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : tur?.ikon}
          </div>
          <div style={{ minWidth: 150 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: T.textPrimary }}>{d.toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" })}</div>
            <div style={{ fontSize: 13, color: T.textSecondary, marginTop: 2 }}>Saat {yerelSaat(z)}</div>
          </div>
          <div style={{ flex: 1, minWidth: 160 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: T.textPrimary }}>{p.platform ? p.platform + " · " : ""}{tur?.label || turAdi(p.icerik_turu)}{p.adet > 1 ? ` · ${p.adet} adet` : ""}{cokHesap && !String(p.id).startsWith("k") && <span style={{ color: T.textMuted, fontWeight: 500 }}> · {hesapAdi(bag, p.ig_user_id)}</span>}</div>
            {p.kaynak && <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 2 }}>{p.kaynak}</div>}
            {p.aciklama && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 3, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{p.aciklama}</div>}
          </div>
          {/* Hikaye 24 saat sonra Instagram'dan kalkar, bağlantısı açılmaz */}
          {p.baglanti && (p.icerik_turu !== "story" || Date.now() - d.getTime() < 86400000) && <Btn onClick={() => window.open(p.baglanti, "_blank")} style={{ fontSize: 11.5, padding: "6px 11px" }}>Instagram'da aç</Btn>}
        </div>
      </div>;
    })}
    {liste.length > adet && <Btn onClick={() => setAdet(a => a + 20)}>Daha eskileri göster ({liste.length - adet})</Btn>}
  </div>;
}

function GorselStudyosu({ client, currentStaff, setClients }) {
  const [bilgi, setBilgi] = useState(null);
  const [saglayici, setSaglayici] = useState("");
  const [konu, setKonu] = useState("");
  const [istem, setIstem] = useState("");
  const [oran, setOran] = useState("3:4");
  const [sure, setSure] = useState(5);
  const [referanslar, setReferanslar] = useState([]); // [{ yol, depo, ad, onizleme }]
  const [yukleniyor, setYukleniyor] = useState(false);
  const [yuklemeYuzde, setYuklemeYuzde] = useState(null);
  const [is, setIs] = useState(null);
  const [durum, setDurum] = useState(null);
  const [mesgul, setMesgul] = useState(false);
  const [onerBekle, setOnerBekle] = useState(false);
  const [hata, setHata] = useState("");
  const [aciklama, setAciklama] = useState("");
  const [aciklamaBekle, setAciklamaBekle] = useState(false);
  const [kaydedildi, setKaydedildi] = useState(false);
  const dosyaRef = useRef(null);

  useEffect(() => {
    panelFetch("/.netlify/functions/yapay-zeka?islem=saglayicilar").then(r => r.json()).then(j => {
      setBilgi(j);
      const ilk = (j.saglayicilar || []).find(s => s.hazir && s.tur === "gorsel") || (j.saglayicilar || []).find(s => s.hazir);
      if (ilk) setSaglayici(ilk.id);
    }).catch(() => setHata("Yapay zekâ araçları alınamadı."));
  }, []);

  // İş durumu: bitene kadar 3 saniyede bir sorulur
  useEffect(() => {
    if (!is) return;
    let iptal = false;
    const sor = async () => {
      try {
        const r = await panelFetch(`/.netlify/functions/yapay-zeka?islem=durum&is=${is}`);
        const j = await r.json().catch(() => ({}));
        if (iptal) return;
        setDurum(j);
        if (j.durum === "tamam") { setMesgul(false); setKaydedildi(false); return; }
        if (j.durum === "hata") { setMesgul(false); setHata(j.hata || "Üretilemedi."); return; }
      } catch (e) { /* ağ hatası: tekrar denenir */ }
      if (!iptal) setTimeout(sor, 3000);
    };
    sor();
    return () => { iptal = true; };
  }, [is]);

  const liste = (bilgi?.saglayicilar || []).filter(s => s.hazir);
  const videoArac = liste.find(s => s.id === "gemini_video") || liste.find(s => s.tur === "video");
  const secili = liste.find(s => s.id === saglayici);
  const video = secili?.tur === "video";
  const sureler = secili?.sureler || [5, 10];
  useEffect(() => { if (video && !sureler.includes(sure)) setSure(sureler[0]); }, [saglayici]); // araç değişince geçerli süreye dön
  const medyaGorselleri = (client.media || []).filter(m => m.type === "image" && m.storageType === "supabase" && m.storagePath);
  // Kaydedilenler: müşterinin daha önce Stüdyo'da kaydettiği ya da yüklediği görsel ve videolar (önizleme bağlantıları imzalanır)
  const kayitlilar = (client.media || []).filter(m => (m.type === "image" || m.type === "video") && m.storageType === "supabase" && m.storagePath).slice(0, 24);
  const [kayitOnizleme, setKayitOnizleme] = useState({});
  useEffect(() => {
    const eksik = kayitlilar.map(m => m.storagePath).filter(y => !kayitOnizleme[y]);
    if (!eksik.length) return;
    supabase.storage.from(MUSTERI_DEPO).createSignedUrls(eksik, 3600).then(({ data }) => {
      const m = {}; (data || []).forEach(x => { if (x.signedUrl) m[x.path] = x.signedUrl; });
      setKayitOnizleme(o => ({ ...o, ...m }));
    }).catch(() => {});
  }, [kayitlilar.map(m => m.storagePath).join("|")]);

  // Logo / fotoğraf yükleme: müşterinin Medya deposuna gider, referans olarak eklenir
  const dosyaYukle = async (e) => {
    const dosyalar = [...(e.target.files || [])]; e.target.value = "";
    if (!dosyalar.length) return;
    setYukleniyor(true); setHata("");
    for (const f of dosyalar.slice(0, 6)) {
      if (!f.type.startsWith("image/")) { setHata(`${f.name}: yalnızca görsel yüklenebilir.`); continue; }
      const yol = `${client.id}-ref-${Date.now()}-${guvenliAd(f.name)}`;
      try {
        setYuklemeYuzde(0);
        await depoyaYukleIlerlemeli(MUSTERI_DEPO, yol, f, (oran) => setYuklemeYuzde(Math.round(oran * 100)));
      } catch (e) { setHata(`${f.name} yüklenemedi: ${e.message}`); continue; }
      setReferanslar(r => [...r, { yol, depo: MUSTERI_DEPO, ad: f.name, onizleme: URL.createObjectURL(f) }]);
    }
    setYuklemeYuzde(null);
    setYukleniyor(false);
  };
  const medyadanEkle = async (storagePath) => {
    if (!storagePath || referanslar.find(r => r.yol === storagePath)) return;
    const m = medyaGorselleri.find(x => x.storagePath === storagePath);
    let onizleme = null;
    try { const { data } = await supabase.storage.from(MUSTERI_DEPO).createSignedUrl(storagePath, 3600); onizleme = data?.signedUrl || null; } catch (e) { /* önizlemesiz */ }
    setReferanslar(r => [...r, { yol: storagePath, depo: MUSTERI_DEPO, ad: m?.name || storagePath, onizleme }]);
  };
  const referansCikar = (yol) => setReferanslar(r => r.filter(x => x.yol !== yol));
  const uretilenReferansYap = (d, onizleme) => { if (!referanslar.find(r => r.yol === d.yol)) setReferanslar(r => [...r, { yol: d.yol, depo: d.depo || MUSTERI_DEPO, ad: d.ad, onizleme }]); };

  const istemOner = async () => {
    setOnerBekle(true); setHata("");
    try {
      const r = await panelFetch("/.netlify/functions/yapay-zeka", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ islem: "istem", musteriAd: client?.name || "", sektor: client?.category || "", tur: video ? "video" : "Instagram görseli", konu: konu + (referanslar.length ? " (yüklenen logo/fotoğraflar görselde kullanılacak)" : "") }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Hata ${r.status}`);
      setIstem(j.metin || "");
    } catch (e) { setHata("İstem önerilemedi: " + e.message); }
    setOnerBekle(false);
  };

  const baslat = async (aracId) => {
    const arac = liste.find(s => s.id === aracId); if (!arac) return;
    const videoMu = arac.tur === "video";
    if (!videoMu && !istem.trim() && !konu.trim()) { setHata("Ne üretileceğini yazın ya da 'İstem öner' deyin."); return; }
    if (videoMu && arac.referansZorunlu && !referanslar.length) { setHata("Canlandırmak için önce bir görsel yükleyin ya da üretin ve referans olarak ekleyin."); return; }
    if (videoMu && !referanslar.length && !istem.trim() && !konu.trim()) { setHata("Videonun ne olacağını yazın ya da bir görsel ekleyin."); return; }
    setHata(""); setDurum(null); setMesgul(true); setAciklama("");
    try {
      const r = await panelFetch("/.netlify/functions/yapay-zeka", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ islem: "baslat", saglayici: aracId, istem: istem.trim() || konu.trim(), oran, sure, referanslar: referanslar.map(x => ({ yol: x.yol, depo: x.depo })), musteriAd: client?.name || "", clientId: client.id }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Hata ${r.status}`);
      setIs(j.is);
    } catch (e) { setHata(e.message); setMesgul(false); }
  };

  // Üretilen dosyaları müşterinin Medya'sına kaydet (dosya zaten client-media deposunda; kayıt satırı eklenir)
  const medyayaKaydet = async () => {
    const dosyalar = durum?.dosyalar || [];
    if (!dosyalar.length) return;
    const yeniler = [];
    for (const d of dosyalar) {
      const satir = { client_id: client.id, name: d.ad, type: d.tur === "video" ? "video" : "image", size: boyutYaz(d.boyut), date: new Date().toLocaleDateString("tr-TR"), storage_path: d.yol, storage_type: "supabase", uploader_id: currentStaff?.id || null, uploader_name: currentStaff?.name || "Yapay zekâ", uploaded_at: new Date().toISOString() };
      const { data, error } = await supabase.from("media").insert(satir).select().single();
      if (error) { swalAlert("Medya'ya kaydedilemedi: " + error.message); return; }
      yeniler.push({ id: data.id, name: data.name, type: data.type, size: data.size, date: data.date, storagePath: data.storage_path, storageType: data.storage_type, uploaderName: data.uploader_name || "", uploadedAt: data.uploaded_at || null });
    }
    if (typeof setClients === "function") setClients(cs => cs.map(c => c.id === client.id ? { ...c, media: [...yeniler, ...(c.media || [])] } : c));
    setKaydedildi(true);
  };

  const aciklamaOner = async () => {
    setAciklamaBekle(true);
    try {
      const r = await panelFetch("/.netlify/functions/yapay-zeka", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ islem: "aciklama", musteriAd: client?.name || "", sektor: client?.category || "", tur: video ? "Reels" : "Post", konu, istem }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Hata ${r.status}`);
      setAciklama(j.metin || "");
    } catch (e) { setHata("Açıklama önerilemedi: " + e.message); }
    setAciklamaBekle(false);
  };

  const bitti = durum?.durum === "tamam";
  const kutu = { background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: 14, padding: 14, marginBottom: 14 };

  if (bilgi && liste.length === 0) return <div style={{ fontSize: 13, lineHeight: 1.6, color: T.textSecondary, background: T.bgInput, padding: 16, borderRadius: 12 }}>
    Henüz hiçbir yapay zekâ anahtarı tanımlı değil. Netlify → Environment variables bölümüne en az birini ekleyin, sonra yeniden yayınlayın:
    <ul style={{ margin: "8px 0 0 18px" }}>{(bilgi.saglayicilar || []).map(s => <li key={s.id}><b>{s.ad}</b>: <code>{s.anahtar}</code></li>)}</ul>
  </div>;
  if (!bilgi) return <div style={{ fontSize: 12, color: T.textMuted }}>{hata || "Hazırlanıyor…"}</div>;

  return <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.1fr) minmax(0,1fr)", gap: 16, alignItems: "start" }}>
    <div>
      <div style={kutu}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: T.textPrimary, marginBottom: 8 }}>1. Logo ve fotoğraflar (isteğe bağlı)</div>
        <div style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 8 }}>Yüklediğiniz logo ya da ürün fotoğrafı görselin içinde kullanılır; "Canlandır" seçili ilk görseli videoya çevirir.</div>
        <input ref={dosyaRef} type="file" accept="image/*" multiple onChange={dosyaYukle} style={{ display: "none" }} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Btn onClick={() => dosyaRef.current?.click()} disabled={yukleniyor}>{yukleniyor ? `Yükleniyor… ${yuklemeYuzde != null ? `%${yuklemeYuzde}` : ""}` : "⬆ Logo / fotoğraf yükle"}</Btn>
          {medyaGorselleri.length > 0 && <div style={{ minWidth: 200 }}><Select value="" onChange={e => medyadanEkle(e.target.value)}><option value="">+ Kaydedilenlerden seç</option>{medyaGorselleri.map(m => <option key={m.id} value={m.storagePath}>{m.name}</option>)}</Select></div>}
        </div>
        {referanslar.length > 0 && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          {referanslar.map((r, i) => <div key={r.yol} style={{ position: "relative", width: 86, height: 86, borderRadius: 10, overflow: "hidden", border: `2px solid ${i === 0 ? T.amber : T.border}`, background: T.bgInput }} title={r.ad}>
            {r.onizleme ? <img src={r.onizleme} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <div style={{ fontSize: 10, padding: 6, color: T.textMuted, wordBreak: "break-all" }}>{r.ad}</div>}
            <button onClick={() => referansCikar(r.yol)} title="Kaldır" style={{ position: "absolute", top: 2, right: 2, border: "none", borderRadius: 8, background: "rgba(0,0,0,.6)", color: "#fff", width: 20, height: 20, cursor: "pointer", fontSize: 11 }}>✕</button>
            {i === 0 && <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, fontSize: 9, textAlign: "center", background: "rgba(0,0,0,.55)", color: "#fff", padding: "2px 0" }}>ana referans</div>}
          </div>)}
        </div>}
      </div>

      <div style={kutu}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: T.textPrimary, marginBottom: 8 }}>2. Ne istiyorsunuz?</div>
        <FormField label={video ? "Ne olsun? (Türkçe, kısa; görsel seçtiyseniz hareketi tarif edin)" : "Konu (Türkçe, kısa)"}>
          <div style={{ display: "flex", gap: 8 }}>
            <div style={{ flex: 1 }}><Input value={konu} onChange={e => setKonu(e.target.value)} placeholder={`Örn. ${client?.name || "işletme"} için hafta sonu kahvaltı duyurusu, logomuz köşede`} /></div>
            {bilgi?.metin && <Btn onClick={istemOner} disabled={onerBekle}>{onerBekle ? "Yazılıyor…" : "İstem öner"}</Btn>}
          </div>
        </FormField>
        <FormField label="İstem (modele giden ayrıntılı tarif; boş bırakılırsa konu kullanılır)"><Textarea value={istem} onChange={e => setIstem(e.target.value)} minHeight={90} placeholder="A cozy seaside breakfast table at golden hour, the uploaded logo placed subtly in the corner…" /></FormField>
        <FormField label="Oran">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[["1:1", "Kare 1:1"], ["3:4", "Post 3:4"], ["9:16", "Hikaye / Reels 9:16"], ["16:9", "Yatay 16:9"]].map(([k, l]) => <Btn key={k} variant={oran === k ? "primary" : "ghost"} onClick={() => setOran(k)}>{l}</Btn>)}
          </div>
        </FormField>
      </div>

      <div style={kutu}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: T.textPrimary, marginBottom: 8 }}>3. Araç</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
          {liste.map(s => <Btn key={s.id} variant={saglayici === s.id ? "primary" : "ghost"} onClick={() => { setSaglayici(s.id); setHata(""); }}>{s.ad}</Btn>)}
        </div>
        {secili && <div style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 10 }}>{SAGLAYICI_IPUCU[secili.id]}</div>}
        {video && <FormField label="Video süresi"><div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{sureler.map(n => <Btn key={n} variant={sure === n ? "primary" : "ghost"} onClick={() => setSure(n)}>{n} sn</Btn>)}</div></FormField>}
        {hata && <div style={{ fontSize: 12.5, color: T.redText, background: T.redDim || "rgba(229,72,77,.12)", padding: "8px 12px", borderRadius: 9, marginBottom: 10 }}>{hata}</div>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!video && <Btn variant="primary" onClick={() => baslat(saglayici)} disabled={mesgul || !secili}>{mesgul ? "Üretiliyor…" : "✨ Görsel üret"}</Btn>}
          {video && <Btn variant="primary" onClick={() => baslat(saglayici)} disabled={mesgul || (secili?.referansZorunlu && !referanslar.length)}>{mesgul ? "Üretiliyor…" : (referanslar.length ? "🎬 Canlandır (video üret)" : "🎬 Video üret")}</Btn>}
          {!video && videoArac && referanslar.length > 0 && <Btn onClick={() => baslat(videoArac.id)} disabled={mesgul}>🎬 İlk referansı canlandır</Btn>}
        </div>
        {mesgul && <div style={{ fontSize: 12, color: T.textSecondary, marginTop: 10 }}>Üretiliyor… {durum?.asama ? `(${durum.asama})` : ""} Sayfadan ayrılmayın.</div>}
      </div>
    </div>

    <div>
      <div style={kutu}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: T.textPrimary, marginBottom: 8 }}>Sonuç</div>
        {!bitti && !mesgul && <div style={{ fontSize: 12, color: T.textMuted, padding: 24, textAlign: "center", border: `1px dashed ${T.border}`, borderRadius: 10 }}>Üretilen görsel ya da video burada görünür.</div>}
        {mesgul && <div style={{ fontSize: 12, color: T.textMuted, padding: 24, textAlign: "center", border: `1px dashed ${T.border}`, borderRadius: 10 }}>⏳ {durum?.asama || "Hazırlanıyor"}…</div>}
        {bitti && <>
          <div style={{ display: "grid", gap: 10 }}>
            {(durum.dosyalar || []).map((d, i) => <div key={d.yol} style={{ border: `1px solid ${T.border}`, borderRadius: 10, overflow: "hidden", background: T.bgInput }}>
              {d.tur === "video"
                ? <video src={durum.onizleme?.[i] || undefined} controls style={{ width: "100%", display: "block", maxHeight: 420 }} />
                : <img src={durum.onizleme?.[i] || undefined} alt="" style={{ width: "100%", display: "block" }} />}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "6px 8px", fontSize: 11, color: T.textMuted }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.ad}</span>
                <span style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  {durum.onizleme?.[i] && <a href={durum.onizleme[i]} target="_blank" rel="noreferrer" style={{ color: T.textSecondary }}>Aç</a>}
                  {d.tur !== "video" && <button onClick={() => uretilenReferansYap(d, durum.onizleme?.[i])} style={{ border: "none", background: "transparent", color: T.amberText || "#E8A100", cursor: "pointer", fontSize: 11, padding: 0 }}>Referans yap</button>}
                </span>
              </div>
            </div>)}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <Btn variant="primary" onClick={medyayaKaydet} disabled={kaydedildi}>{kaydedildi ? "✓ Kaydedildi" : "💾 Kaydet"}</Btn>
            <Btn onClick={() => baslat(saglayici)} disabled={mesgul}>Yeniden üret</Btn>
            {bilgi?.metin && <Btn onClick={aciklamaOner} disabled={aciklamaBekle}>{aciklamaBekle ? "Yazılıyor…" : "✍️ Açıklama öner"}</Btn>}
          </div>
          {aciklama && <div style={{ marginTop: 10 }}>
            <Textarea value={aciklama} onChange={e => setAciklama(e.target.value)} minHeight={110} />
            <div style={{ marginTop: 6 }}><Btn onClick={() => { navigator.clipboard?.writeText(aciklama); }}>Kopyala</Btn></div>
          </div>}
          <div style={{ fontSize: 11, color: T.textMuted, marginTop: 10 }}>Kaydedilen dosya aşağıdaki "Kaydedilenler" bölümünde saklanır; indirip Paylaşım Planlayıcı'da kullanabilirsiniz.</div>
        </>}
      </div>
      {kayitlilar.length > 0 && <div style={kutu}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: T.textPrimary, marginBottom: 8 }}>Kaydedilenler ({kayitlilar.length})</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(96px,1fr))", gap: 8 }}>
          {kayitlilar.map(m => { const u = kayitOnizleme[m.storagePath]; return <div key={m.id} title={m.name} style={{ position: "relative", borderRadius: 8, overflow: "hidden", border: `1px solid ${T.border}`, background: T.bgInput, aspectRatio: "1 / 1" }}>
            {u ? (m.type === "video" ? <video src={u} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <img src={u} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />) : <div style={{ fontSize: 10, padding: 6, color: T.textMuted }}>{m.type === "video" ? "🎬" : "🖼"} {m.name}</div>}
            <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, display: "flex", justifyContent: "space-between", gap: 4, padding: "3px 5px", background: "rgba(0,0,0,.55)", fontSize: 10 }}>
              {u && <a href={u} target="_blank" rel="noreferrer" download={m.name} style={{ color: "#fff", textDecoration: "none" }}>İndir</a>}
              {m.type === "image" && <button onClick={() => medyadanEkle(m.storagePath)} style={{ border: "none", background: "transparent", color: "#FFD27A", cursor: "pointer", fontSize: 10, padding: 0 }}>Referans</button>}
            </div>
          </div>; })}
        </div>
      </div>}
    </div>
  </div>;
}

function HesapEslestir({ musteriler, igBag, onDegisti }) {
  const [hesaplar, setHesaplar] = useState(null);
  const [hata, setHata] = useState("");
  const getir = async () => {
    setHata(""); setHesaplar(null);
    const r = await panelFetch("/.netlify/functions/planlayici?islem=hesaplar");
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setHata(j.error || `Hata ${r.status}`); return; }
    setHesaplar(j.hesaplar || []);
  };
  useEffect(() => { getir(); }, []);
  const bagla = async (clientId, hesapId) => {
    const h = (hesaplar || []).find(x => x.id === hesapId);
    const { error } = await supabase.from("clients").update({ ig_user_id: h?.id || null, ig_kullanici_adi: h?.kullanici || null }).eq("id", clientId);
    if (error) return swalAlert("Kaydedilemedi: " + error.message);
    onDegisti();
  };
  // Ek hesaplar (aynı müşterinin ikinci, üçüncü Instagram'ı): clients.ig_ek_hesaplar
  const ekKaydet = async (clientId, liste) => {
    const { error } = await supabase.from("clients").update({ ig_ek_hesaplar: liste }).eq("id", clientId);
    if (error) return swalAlert(/ig_ek_hesaplar/i.test(error.message) ? "Bir müşteriye birden fazla hesap bağlamak için Supabase'de supabase/planlayici-coklu-hesap.sql dosyası çalıştırılmalı." : "Kaydedilemedi: " + error.message);
    onDegisti();
  };
  const ekEkle = (clientId, hesapId) => {
    const h = (hesaplar || []).find(x => x.id === hesapId); if (!h) return;
    const mevcut = Array.isArray(igBag[clientId]?.ig_ek_hesaplar) ? igBag[clientId].ig_ek_hesaplar : [];
    if (igBag[clientId]?.ig_user_id === h.id || mevcut.find(x => String(x.ig_user_id) === h.id)) return;
    ekKaydet(clientId, [...mevcut, { ig_user_id: h.id, ig_kullanici_adi: h.kullanici }]);
  };
  const ekCikar = (clientId, hesapId) => ekKaydet(clientId, (Array.isArray(igBag[clientId]?.ig_ek_hesaplar) ? igBag[clientId].ig_ek_hesaplar : []).filter(x => String(x.ig_user_id) !== String(hesapId)));
  return <div>
    <div style={{ fontSize: 12.5, color: T.textSecondary, marginBottom: 12, lineHeight: 1.6 }}>
      Her müşteriyi kendi Instagram işletme hesabıyla eşleştirin. Listede yalnızca Panormos Business portföyüne eklenmiş (Facebook sayfasına bağlı) Instagram işletme hesapları görünür.
      Bir müşterinin birden fazla Instagram'ı varsa ilkini seçtikten sonra "+ Ek hesap bağla" ile diğerlerini ekleyin; planlarken hangi hesaba gideceği sorulur.
    </div>
    {hata && <div style={{ fontSize: 12.5, color: T.redText, background: T.redDim || "rgba(229,72,77,.12)", padding: "10px 12px", borderRadius: 10, marginBottom: 12 }}>Instagram hesapları alınamadı: {hata}</div>}
    <Btn onClick={getir} style={{ marginBottom: 12 }}>Hesapları yenile</Btn>
    {hesaplar === null && !hata && <div style={{ fontSize: 12, color: T.textMuted }}>Hesaplar alınıyor…</div>}
    {musteriler.map(c => { const ek = Array.isArray(igBag[c.id]?.ig_ek_hesaplar) ? igBag[c.id].ig_ek_hesaplar : []; const bagli = new Set([igBag[c.id]?.ig_user_id, ...ek.map(x => String(x.ig_user_id))].filter(Boolean));
      return <div key={c.id} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}`, flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: 160, fontSize: 13, color: T.textPrimary, paddingTop: 8 }}>{c.name}</div>
      <div style={{ width: 300 }}>
        <Select value={igBag[c.id]?.ig_user_id || ""} onChange={e => bagla(c.id, e.target.value)}>
          <option value="">{igBag[c.id]?.ig_user_id ? "Bağlantıyı kaldır" : "Instagram hesabı seçin"}</option>
          {igBag[c.id]?.ig_user_id && !(hesaplar || []).find(h => h.id === igBag[c.id].ig_user_id) && <option value={igBag[c.id].ig_user_id}>@{igBag[c.id].ig_kullanici_adi || igBag[c.id].ig_user_id}</option>}
          {(hesaplar || []).map(h => <option key={h.id} value={h.id}>@{h.kullanici} ({h.sayfa})</option>)}
        </Select>
        {igBag[c.id]?.ig_user_id && <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          {ek.map(h => <span key={h.ig_user_id} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, padding: "3px 8px", borderRadius: 8, background: T.bgInput, color: T.textPrimary }}>@{h.ig_kullanici_adi || h.ig_user_id}<button title="Ek hesabı kaldır" onClick={() => ekCikar(c.id, h.ig_user_id)} style={{ border: "none", background: "transparent", color: T.textMuted, cursor: "pointer", padding: 0, fontSize: 12 }}>✕</button></span>)}
          <div style={{ minWidth: 170, flex: 1 }}><Select value="" onChange={e => e.target.value && ekEkle(c.id, e.target.value)}>
            <option value="">+ Ek hesap bağla</option>
            {(hesaplar || []).filter(h => !bagli.has(h.id)).map(h => <option key={h.id} value={h.id}>@{h.kullanici} ({h.sayfa})</option>)}
          </Select></div>
        </div>}
      </div>
    </div>; })}
  </div>;
}

// ─────────────────────────────────────────────
// Müşteri → Instagram sekmesi: aylık istatistikler ve PDF rapor
// ─────────────────────────────────────────────
const sayiYaz = (n) => (n === null || n === undefined) ? "—" : Number(n).toLocaleString("tr-TR");
const kacay = (n) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n); return `${d.getFullYear()}-${ikiHane(d.getMonth() + 1)}`; };
const ayYaz = (a) => { const [y, m] = a.split("-").map(Number); return `${AYLAR[m - 1]} ${y}`; };
const kacis = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function InstagramIstatistik({ client, currentStaff }) {
  const [ay, setAy] = useState(kacay(0));
  const [veri, setVeri] = useState(null);
  const [hata, setHata] = useState("");
  const [yukleniyor, setYukleniyor] = useState(false);
  const [reklamlar, setReklamlar] = useState([]); // o ayki reklamlar (PDF'e de girer)
  const [ozet, setOzet] = useState(null); // son 6 ayın özeti (grafik + önceki aya göre değişim)
  const [ozetEksik, setOzetEksik] = useState(0);
  // Dönem: 1 = tek ay; 3 / 6 / 9 / 12 = seçili ayla biten dönem. Ekran ve PDF aynı veriyi kullanır.
  const [donem, setDonem] = useState(1);
  const [donemV, setDonemV] = useState(null); // { aylar, onceki, medya, hesap, gunler, eksikAy }
  // Müşterinin bağlı hesapları; birden fazlaysa seçim kutusu çıkar ("" = birincil)
  const [hesaplar, setHesaplar] = useState([]);
  const [hesap, setHesap] = useState("");
  useEffect(() => {
    let iptal = false; setHesaplar([]); setHesap("");
    panelFetch(`/.netlify/functions/planlayici?islem=musteri-hesaplar&client=${client.id}`).then(r => r.json()).then(j => { if (!iptal) setHesaplar(j.hesaplar || []); }).catch(() => {});
    return () => { iptal = true; };
  }, [client.id]);
  const hesapParam = hesap ? `&ig=${hesap}` : "";

  const getir = async (yenile = false) => {
    setYukleniyor(true); setHata("");
    try {
      const r = await panelFetch(`/.netlify/functions/planlayici?islem=istatistik&client=${client.id}&ay=${ay}${hesapParam}${yenile ? "&yenile=1" : ""}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Hata ${r.status}`);
      setVeri(j);
    } catch (e) { setHata(e.message); setVeri(null); }
    setYukleniyor(false);
  };
  useEffect(() => { getir(); }, [client.id, ay, hesap]);
  // Son 6 ay: önbellekte olmayan aylar sunucuda teker teker hesaplanır, bitene kadar tekrar sorulur
  useEffect(() => {
    let iptal = false, sayac = 0;
    setOzet(null); setOzetEksik(0);
    const sor = async () => {
      try {
        const r = await panelFetch(`/.netlify/functions/planlayici?islem=ozet&client=${client.id}&ay=${ay}&adet=6${hesapParam}`);
        const j = await r.json().catch(() => ({}));
        if (iptal || !r.ok || !j.bagli) return;
        setOzet(j.aylar || []); setOzetEksik(j.eksik || 0);
        if (j.eksik > 0 && sayac++ < 8) setTimeout(sor, 1500);
      } catch (e) { /* özet olmadan da sayfa çalışır */ }
    };
    sor();
    return () => { iptal = true; };
  }, [client.id, ay, hesap]);

  const medya = veri?.medya || [];
  const top = (k) => medya.reduce((s, x) => s + (Number(x[k]) || 0), 0);
  // Instagram ayrılan sayısını vermediyse 0 değil, bilinmiyor (null) sayılır
  const ayrilanVar = (g) => (g || []).some(x => x.ayrilan != null);
  const tk = veri?.takipci ? { ...veri.takipci, ayrilan: ayrilanVar(veri.takipci.gunler) ? veri.takipci.ayrilan : null } : {};
  const buAyOz = (ozet || []).find(o => o.ay === ay), oncekiOz = (ozet || [])[(ozet || []).findIndex(o => o.ay === ay) - 1];
  const degisim = (k) => {
    if (!buAyOz?.veriVar || !oncekiOz?.veriVar) return null;
    const a = Number(buAyOz[k]), b = Number(oncekiOz[k]);
    if (!isFinite(a) || !isFinite(b)) return null;
    if (b === 0) return a === 0 ? { yuzde: 0, fark: 0 } : { yuzde: null, fark: a - b };
    return { yuzde: Math.round(((a - b) / b) * 100), fark: a - b };
  };
  const okYazi = (d) => {
    if (!d) return null;
    const yon = d.fark > 0 ? "▲" : d.fark < 0 ? "▼" : "•";
    const renk = d.fark > 0 ? (T.greenText || "#2DBE6C") : d.fark < 0 ? (T.redText || "#E5484D") : T.textMuted;
    return { metin: `${yon} ${d.yuzde === null ? (d.fark > 0 ? "+" : "") + sayiYaz(d.fark) : (d.yuzde > 0 ? "+" : "") + d.yuzde + "%"} önceki aya göre`, renk };
  };
  const DEGISIM_ANAHTARI = { "Takipçi": "takipci", "Bu ay paylaşım": "paylasim", "Görüntülenme": "goruntulenme", "Erişilen hesap": "erisim", "Beğeni": "begeni", "Yorum": "yorum", "Kaydetme": "kaydetme", "Paylaşım (gönderim)": "paylasimSayisi", "Profil ziyareti": "profil", "Yeni takipçi (ay)": "yeniTakipci", "Bırakan (ay)": "ayrilan" };
  const ozetKutu = [
    ["Takipçi", veri?.hesap?.takipci], ["Yeni takipçi (ay)", tk.kayitVar ? tk.yeni : null], ["Bırakan (ay)", tk.kayitVar ? tk.ayrilan : null], ["Net değişim", tk.kayitVar ? (tk.net > 0 ? "+" + sayiYaz(tk.net) : sayiYaz(tk.net)) : null],
    ["Bu ay paylaşım", medya.length],
    ["Görüntülenme", veri?.genel?.views ?? top("goruntulenme")], ["Erişilen hesap", veri?.genel?.reach ?? top("erisim")],
    ["Beğeni", top("begeni")], ["Yorum", top("yorum")], ["Kaydetme", top("kaydetme")], ["Paylaşım (gönderim)", top("paylasim")],
    ["Profil ziyareti", veri?.genel?.profile_views ?? null],
  ];
  const gMedya = donem > 1 ? (donemV?.medya || []) : medya; // ekranda gösterilen paylaşımlar
  const ozet_ = ozetKutu; // PDF ve kutular bu listeyi kullanır

  // Grafikli, antetli aylık rapor (PDF ya da yazıcı). Görseller sunucu üzerinden alınır (Instagram CDN'i tarayıcıya izin vermez)
  const [raporBusy, setRaporBusy] = useState(false);
  const gorselVeri = async (url) => { try { const r = await panelFetch(`/.netlify/functions/planlayici?islem=gorsel&url=${encodeURIComponent(url)}`); const j = await r.json().catch(() => ({})); if (!r.ok || !j.veri) console.warn("Rapor görseli alınamadı:", r.status, j.error || ""); return r.ok && j.veri ? j.veri : ""; } catch (e) { console.warn("Rapor görseli alınamadı:", e.message); return ""; } };
  const rapor = async (asPdf) => {
    setRaporBusy(true);
    try {
      await loadQuoteSettings();
      const aktifS = await aktifSaatAl(client.id, hesap).then(v => { const y = yogunSaatler(v.saatler); return y ? { v, yogun: y } : null; }).catch(() => null);
      const d = (k) => (buAyOz?.veriVar && oncekiOz?.veriVar) ? rDegisim(buAyOz[k], oncekiOz[k]) : null;
      const etkilesim = top("begeni") + top("yorum") + top("kaydetme") + top("paylasim");
      const erisim = veri?.genel?.reach ?? top("erisim"), goruntulenme = veri?.genel?.views ?? top("goruntulenme");
      const gonderiErisim = top("erisim"), gonderiGoruntulenme = top("goruntulenme");
      // Etkileşim oranı gönderilerin kendi erişimine göre (hesap erişimi reklamla şiştiğinde yanıltmasın)
      const oran = gonderiErisim ? etkilesim / gonderiErisim * 100 : null;
      const oranYaz = (x) => x === null ? "—" : "%" + (x < 1 ? x.toFixed(2) : x.toFixed(1)).replace(".", ",");
      const reklamEtkisi = gonderiErisim > 0 && erisim > gonderiErisim * 3;
      const sirali = [...medya].sort((a, b) => (Number(b.goruntulenme) || 0) - (Number(a.goruntulenme) || 0));
      const enIyi = sirali.slice(0, 5);
      const [foto, ...kucukler] = await Promise.all([veri?.hesap?.foto ? gorselVeri(veri.hesap.foto) : "", ...enIyi.map(x => x.gorsel ? gorselVeri(x.gorsel) : "")]);
      const turler = ["reels", "carousel", "post", "story"].map(t => { const l = medya.filter(x => x.tur === t); return { t, adet: l.length, ort: l.length ? Math.round(l.reduce((s, x) => s + (Number(x.goruntulenme) || 0), 0) / l.length) : 0, etk: l.reduce((s, x) => s + (Number(x.begeni) || 0) + (Number(x.yorum) || 0) + (Number(x.kaydetme) || 0) + (Number(x.paylasim) || 0), 0) }; }).filter(x => x.adet);
      const enIyiTur = [...turler].sort((a, b) => b.ort - a.ort)[0];
      const gunler = GUNLER.map((g, i) => { const l = medya.filter(x => new Date(x.zaman).getDay() === i); return { g, adet: l.length, ort: l.length ? Math.round(l.reduce((s, x) => s + (Number(x.goruntulenme) || 0), 0) / l.length) : 0 }; }).filter(x => x.adet);
      const enIyiGun = [...gunler].sort((a, b) => b.ort - a.ort)[0];
      const aylar = (ozet || []).filter(o => o.veriVar);
      const ayEt = aylar.map(o => { const [y, m] = o.ay.split("-").map(Number); return AYLAR[m - 1].slice(0, 3) + " " + String(y).slice(2); });
      const yuzdeYaz = (x) => !x ? "" : x.yuzde === null ? ` (önceki aya göre ${x.fark > 0 ? "+" : ""}${rSayi(x.fark)})` : x.yuzde >= 1000 ? ` (önceki ayın ${Math.round(x.yuzde / 100 + 1)} katı)` : ` (${x.yuzde > 0 ? "+" : ""}${x.yuzde}% önceki aya göre)`;
      const vurgular = [
        { baslik: `${rSayi(erisim)} hesaba ulaşıldı`, metin: `Hesap bu ay toplam ${rSayi(goruntulenme)} görüntülenme aldı${yuzdeYaz(d("erisim"))}.`, renk: "#F25124" },
        reklamEtkisi ? { baslik: "Reklam ve keşfet etkisi", metin: `Ay içindeki ${medya.length} paylaşımın kendi erişimi ${rSayi(gonderiErisim)}; hesap geneli erişimin büyük bölümü reklamlar, keşfet ve hikâyelerden geldi.`, renk: "#E0A800" } : null,
        oran !== null ? { baslik: `Gönderi etkileşim oranı ${oranYaz(oran)}`, metin: `Gönderilere ulaşan her 100 hesaptan ${(oran < 1 ? oran.toFixed(2) : oran.toFixed(1)).replace(".", ",")} tanesi etkileşime girdi; toplam ${rSayi(etkilesim)} etkileşim${yuzdeYaz(d("etkilesim"))}.`, renk: "#2D5BFF" } : null,
        tk.kayitVar ? { baslik: `${tk.net > 0 ? "+" : ""}${rSayi(tk.net)} net takipçi`, metin: `${rSayi(tk.yeni)} yeni takipçi kazanıldı, ${tk.ayrilan === null ? "ayrılanlar düşülünce net değişim " + (tk.net > 0 ? "+" : "") + rSayi(tk.net) : rSayi(tk.ayrilan) + " kişi ayrıldı"}. Ay sonu takipçi sayısı ${rSayi(tk.bitis ?? veri?.hesap?.takipci)}.`, renk: "#22B07D" } : { baslik: `${rSayi(veri?.hesap?.takipci)} takipçi`, metin: `Hesabın güncel takipçi sayısı. Aylık takipçi kazanım ve kayıp analizi bir sonraki raporda yer alacak.`, renk: "#22B07D" },
        enIyi[0] ? { baslik: "En çok izlenen içerik", metin: `${turAdi(enIyi[0].tur)} · ${zamanYaz(enIyi[0].zaman).split(" · ")[0]} · ${rSayi(enIyi[0].goruntulenme)} görüntülenme, ${rSayi(enIyi[0].begeni)} beğeni.`, renk: "#7B3FF2" } : null,
        enIyiTur && turler.length > 1 ? { baslik: `En verimli format: ${turAdi(enIyiTur.t)}`, metin: `${enIyiTur.adet} paylaşımda ortalama ${rSayi(enIyiTur.ort)} görüntülenme.`, renk: "#FF2E88" } : null,
        enIyiGun && gunler.length > 1 && enIyiGun.adet > 1 ? { baslik: `En iyi gün: ${enIyiGun.g}`, metin: `${enIyiGun.g} günü yapılan ${enIyiGun.adet} paylaşım ortalama ${rSayi(enIyiGun.ort)} görüntülenme aldı.`, renk: "#E0A800" } : null,
        medya.length < 4 ? { baslik: "Paylaşım sıklığı", metin: `Bu ay ${medya.length} paylaşım yapıldı. Düzenli ve daha sık içerik, erişim ve takipçi artışının temel koşuludur.`, renk: "#9CA3AF" } : null,
      ];
      const kpi = [
        { etiket: "Takipçi", deger: veri?.hesap?.takipci, degisim: d("takipci"), renk: "#22B07D" },
        { etiket: "Erişilen hesap", deger: erisim, degisim: d("erisim"), renk: "#F25124" },
        { etiket: "Görüntülenme", deger: goruntulenme, degisim: d("goruntulenme"), renk: "#2D5BFF" },
        { etiket: "Etkileşim", deger: etkilesim, degisim: d("etkilesim"), renk: "#7B3FF2" },
        { etiket: "Beğeni", deger: top("begeni"), degisim: d("begeni"), renk: "#EF4444" },
        { etiket: "Yorum", deger: top("yorum"), degisim: d("yorum"), renk: "#8B5CF6" },
        { etiket: "Kaydetme", deger: top("kaydetme"), degisim: d("kaydetme"), renk: "#F59E0B" },
        { etiket: "Profil ziyareti", deger: veri?.genel?.profile_views ?? null, degisim: d("profil"), renk: "#14B8A6" },
      ];
      const tkGun = tk.kayitVar ? (tk.gunler || []) : [];
      const reklamTop = (k) => reklamlar.reduce((s, r) => s + (Number(r.sonuc?.[k]) || 0), 0);
      const gunYaz = (t) => new Date(t).toLocaleDateString("tr-TR");
      const bolumler = [
        raporKapak({ ustYazi: "Instagram aylık performans raporu", baslik: client.name, altBaslik: `@${veri?.hesap?.kullanici || ""} · ${ayYaz(ay)}`, foto, rozetler: [`${rSayi(veri?.hesap?.takipci)} takipçi`, `${medya.length} paylaşım`, `${rSayi(erisim)} erişim`, `${rSayi(etkilesim)} etkileşim`] }),
        raporKPI(kpi, 4),
        raporBolum("Öne çıkanlar", raporVurgular(vurgular)),
        aylar.length > 1 ? raporBolum("Son aylar", raporIkili(
          raporKutu("Erişim ve görüntülenme", grafikCizgi({ etiketler: ayEt, seriler: [{ ad: "Görüntülenme", degerler: aylar.map(o => o.goruntulenme), renk: "#2D5BFF" }, { ad: "Erişim", degerler: aylar.map(o => o.erisim), renk: "#F25124" }], yukseklik: 190, genislik: 330 })),
          raporKutu("Etkileşim", grafikCubuk({ etiketler: ayEt, seriler: [{ ad: "Etkileşim", degerler: aylar.map(o => o.etkilesim), renk: "#7B3FF2" }], yukseklik: 190, genislik: 330, vurgu: aylar.findIndex(o => o.ay === ay) })))
          + (aylar.filter(o => o.takipci != null).length > 1 ? raporKutu("Takipçi", grafikCizgi({ etiketler: ayEt, seriler: [{ ad: "Takipçi", degerler: aylar.map(o => o.takipci ?? null), renk: "#22B07D" }], yukseklik: 170, sifirdan: false })) : ""), "Önceki aylarla karşılaştırma") : "",
        raporBolum("Bu ayın analizi", raporIkili(
          raporKutu("Etkileşim dağılımı", grafikHalka({ dilimler: [{ ad: "Beğeni", deger: top("begeni"), renk: "#EF4444" }, { ad: "Yorum", deger: top("yorum"), renk: "#8B5CF6" }, { ad: "Kaydetme", deger: top("kaydetme"), renk: "#F59E0B" }, { ad: "Paylaşım", deger: top("paylasim"), renk: "#06B6D4" }], merkez: rKisa(etkilesim), merkezAlt: "etkileşim" })),
          raporKutu("İçerik türlerine göre ortalama görüntülenme", turler.length ? grafikYatayCubuk({ satirlar: turler.map((x, i) => ({ ad: turAdi(x.t), alt: `${x.adet} paylaşım · ${rSayi(x.etk)} etkileşim`, deger: x.ort, renk: RAPOR_PALET[i % RAPOR_PALET.length] })) }) : "<div class='r-kucuk'>Bu ay paylaşım yok</div>"))
          + (gunler.length > 1 && medya.length >= 4 ? raporKutu("Haftanın günlerine göre ortalama görüntülenme", grafikCubuk({ etiketler: gunler.map(x => x.g), seriler: [{ ad: "Ortalama görüntülenme", degerler: gunler.map(x => x.ort), renk: "#2D5BFF" }], yukseklik: 170 })) : "")
          + (tkGun.length ? raporKutu("Günlük takipçi hareketi", grafikCubuk({ etiketler: tkGun.map(x => String(Number(x.gun.slice(8, 10)))), seriler: [{ ad: "Yeni", degerler: tkGun.map(x => x.yeni || 0), renk: "#22B07D" }, { ad: "Ayrılan", degerler: tkGun.map(x => x.ayrilan || 0), renk: "#EF4444" }], yukseklik: 170, degerGoster: false }), `Ay başı ${rSayi(tk.baslangic)} → ay sonu ${rSayi(tk.bitis)} takipçi`) : "")),
        aktifS ? raporBolum("Takipçilerinizin aktif saatleri", raporKutu(`En yoğun: ${aktifS.yogun.metin}`, grafikCubuk({ etiketler: aktifS.v.saatler.map((_, i) => ikiHane(i)), seriler: [{ ad: "Çevrimiçi takipçi (ortalama)", degerler: aktifS.v.saatler.map(x => x || 0), renk: "#2D5BFF" }], yukseklik: 170, degerGoster: false })), `Son ${aktifS.v.gun} günün ortalaması, Türkiye saati`) : "",
        enIyi.length ? raporBolum("En iyi içerikler", raporTablo(["", "Tarih", "Tür", "Açıklama", "Görüntülenme", "Erişim", "Beğeni", "Yorum", "Kaydetme"], enIyi.map((x, i) => [{ html: kucukler[i] ? `<img src="${kucukler[i]}" alt="">` : "" }, zamanYaz(x.zaman).split(" · ")[0], turAdi(x.tur), (x.aciklama || "").slice(0, 70), rSayi(x.goruntulenme), rSayi(x.erisim), rSayi(x.begeni), rSayi(x.yorum), rSayi(x.kaydetme)]), ["sol", "sol", "sol", "sol", "sag", "sag", "sag", "sag", "sag"]), "Görüntülenmeye göre ilk 5") : "",
        reklamlar.length ? raporBolum("Reklamlar", raporKPI([{ etiket: "Reklam", deger: reklamlar.length, renk: "#F25124" }, { etiket: "Erişim", deger: reklamTop("erisim"), renk: "#2D5BFF" }, { etiket: "Tıklama", deger: reklamTop("tiklama"), renk: "#22B07D" }, { etiket: "Harcama", deger: reklamParaYaz(reklamTop("harcama")), renk: "#E0A800" }], 4) + raporTablo(["Reklam", "Amaç", "Tarih", "Erişim", "Gösterim", "Tıklama", "Harcama"], reklamlar.map(r => [r.baslik || reklamAmacAdi(r.amac), reklamAmacAdi(r.amac), `${gunYaz(r.baslangic)}${r.bitis ? " – " + gunYaz(r.bitis) : ""}`, rSayi(r.sonuc?.erisim), rSayi(r.sonuc?.gosterim), rSayi(r.sonuc?.tiklama), reklamParaYaz(r.sonuc?.harcama)]), ["sol", "sol", "sol", "sag", "sag", "sag", "sag"])) : "",
        medya.length ? raporBolum("Tüm paylaşımlar", raporTablo(["Tarih", "Tür", "Açıklama", "Görüntülenme", "Erişim", "Beğeni", "Yorum", "Kaydetme", "Paylaşım"], medya.map(x => [zamanYaz(x.zaman).split(" · ")[0], turAdi(x.tur), (x.aciklama || "").slice(0, 60), rSayi(x.goruntulenme), rSayi(x.erisim), rSayi(x.begeni), rSayi(x.yorum), rSayi(x.kaydetme), rSayi(x.paylasim)]), ["sol", "sol", "sol", "sag", "sag", "sag", "sag", "sag", "sag"]), `${medya.length} paylaşım`) : "",
        `<div class="r-kucuk">Veriler Instagram'dan ${new Date().toLocaleDateString("tr-TR")} tarihinde alındı. Erişim ve görüntülenme hesap geneli değerlerdir; etkileşimler ay içindeki paylaşımların toplamıdır.</div>`,
      ];
      const html = raporHTML({ baslik: `${client.name} · Instagram ${ayYaz(ay)}`, altNot: `${kacis(client.name)} · Instagram raporu · ${kacis(ayYaz(ay))}`, bolumler });
      if (asPdf) downloadPdfFromHTML(html, `${client.name}-Instagram-Raporu-${ay}.pdf`); else openPrintWindow(html);
    } catch (e) { swalAlert("Rapor hazırlanamadı: " + e.message); }
    setRaporBusy(false);
  };

  const [donemDurum, setDonemDurum] = useState("");
  const [donemHata, setDonemHata] = useState("");
  const [donemBekle, setDonemBekle] = useState("");
  const [donemTur, setDonemTur] = useState(0); // Yenile'de artar
  const [tumListe, setTumListe] = useState(false);
  // Aylık özetler: sunucu her çağrıda eksik bir ayı hesaplar (en yeniden eskiye), bitene kadar sorulur
  const ozetTopla = async (adet, iptal, bildir) => {
    let l = [];
    for (let i = 0; i < adet + 6 && !iptal(); i++) {
      const r = await panelFetch(`/.netlify/functions/planlayici?islem=ozet&client=${client.id}&ay=${ay}&adet=${adet}${hesapParam}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Hata ${r.status}`);
      if (!j.bagli) throw new Error("Instagram hesabı bağlı değil");
      l = j.aylar || [];
      if (!(j.eksik > 0)) break;
      bildir?.(l.filter(o => o.veriVar).length);
    }
    return l;
  };
  useEffect(() => {
    setDonemV(null); setDonemHata(""); setDonemBekle(""); setTumListe(false);
    if (donem === 1) return;
    let kapandi = false; const iptal = () => kapandi;
    (async () => {
      try {
        setDonemBekle("Aylar hesaplanıyor…");
        const aylar = (await ozetTopla(donem, iptal, n => { if (!kapandi) setDonemBekle(`Aylar hesaplanıyor… ${n}/${donem}`); })).filter(o => o.veriVar);
        if (kapandi) return;
        if (!aylar.length) throw new Error("Bu dönem için veri alınamadı");
        setDonemBekle("Paylaşımlar toplanıyor…");
        const ayVerileri = await Promise.all(aylar.map(o => panelFetch(`/.netlify/functions/planlayici?islem=istatistik&client=${client.id}&ay=${o.ay}${hesapParam}`).then(r => r.ok ? r.json() : null).catch(() => null)));
        if (kapandi) return;
        const gunler = ayVerileri.flatMap(v => v?.takipci?.gunler || []);
        if (!ayrilanVar(gunler)) aylar.forEach(o => { o.ayrilan = null; });
        const sonuc = { aylar, onceki: null, medya: ayVerileri.flatMap(v => v?.medya || []).sort((x, y) => new Date(y.zaman) - new Date(x.zaman)), hesap: ayVerileri.map(v => v?.hesap).filter(Boolean).pop() || {}, gunler, eksikAy: donem - aylar.length + ayVerileri.filter(v => !v).length };
        setDonemV(sonuc); setDonemBekle("");
        // Önceki aynı uzunluktaki dönem (sunucu en çok 12 ay verir: 3 ve 6 aylıkta karşılaştırılabilir)
        if (donem <= 6 && aylar.length === donem) {
          const onceki = (await ozetTopla(donem * 2, iptal)).slice(0, donem);
          if (!kapandi && onceki.length === donem && onceki.every(o => o.veriVar)) setDonemV({ ...sonuc, onceki });
        }
      } catch (e) { if (!kapandi) { setDonemBekle(""); setDonemHata(e.message); } }
    })();
    return () => { kapandi = true; };
  }, [client.id, ay, hesap, donem, donemTur]);

  const donemRaporu = async (asPdf) => {
    if (!donemV) return;
    const adet = donem;
    setDonemDurum("Rapor hazırlanıyor…");
    try {
      await loadQuoteSettings();
      const aktifS = await aktifSaatAl(client.id, hesap).then(v => { const y = yogunSaatler(v.saatler); return y ? { v, yogun: y } : null; }).catch(() => null);
      const { aylar, medya: tumMedya } = donemV, hesapBilgi = donemV.hesap;

      const T_ = (k) => aylar.reduce((s, o) => s + (Number(o[k]) || 0), 0);
      const ayKisa = (a) => { const [y, m] = a.split("-").map(Number); return AYLAR[m - 1].slice(0, 3) + " " + String(y).slice(2); };
      const ayEt = aylar.map(o => ayKisa(o.ay));
      const donemYazi = `${ayYaz(aylar[0].ay)} – ${ayYaz(aylar[aylar.length - 1].ay)}`;
      const goruntulenme = T_("goruntulenme"), erisim = T_("erisim"), etkilesim = T_("etkilesim"), paylasim = T_("paylasim");
      const profilVar = aylar.some(o => o.profil != null), profil = T_("profil");
      const takipciAylar = aylar.filter(o => o.takipci != null);
      const ilkTakipci = takipciAylar[0]?.takipci ?? null, sonTakipci = hesapBilgi.takipci ?? takipciAylar[takipciAylar.length - 1]?.takipci ?? null;
      const yeniVar = aylar.some(o => o.yeniTakipci != null), yeni = T_("yeniTakipci"), ayrilan = aylar.some(o => o.ayrilan != null) ? T_("ayrilan") : null;
      const ort = (x) => Math.round(x / aylar.length);
      const enIyiAy = [...aylar].sort((a, b) => (b.goruntulenme || 0) - (a.goruntulenme || 0))[0];
      const enCokEtk = [...aylar].sort((a, b) => (b.etkilesim || 0) - (a.etkilesim || 0))[0];
      const ilk = aylar[0], son = aylar[aylar.length - 1];
      const gonderiErisim = tumMedya.reduce((s, x) => s + (Number(x.erisim) || 0), 0);
      const oran = gonderiErisim ? etkilesim / gonderiErisim * 100 : null;
      const oranYaz = (x) => x === null ? "—" : "%" + (x < 1 ? x.toFixed(2) : x.toFixed(1)).replace(".", ",");
      const sirali = [...tumMedya].sort((a, b) => (Number(b.goruntulenme) || 0) - (Number(a.goruntulenme) || 0));
      const enIyi = sirali.slice(0, 10);
      const [foto, ...kucukler] = await Promise.all([hesapBilgi.foto ? gorselVeri(hesapBilgi.foto) : "", ...enIyi.map(x => x.gorsel ? gorselVeri(x.gorsel) : "")]);
      const turler = ["reels", "carousel", "post", "story"].map(t => { const l = tumMedya.filter(x => x.tur === t); return { t, adet: l.length, ort: l.length ? Math.round(l.reduce((s, x) => s + (Number(x.goruntulenme) || 0), 0) / l.length) : 0, etk: l.reduce((s, x) => s + (Number(x.begeni) || 0) + (Number(x.yorum) || 0) + (Number(x.kaydetme) || 0) + (Number(x.paylasim) || 0), 0) }; }).filter(x => x.adet);
      const enIyiTur = [...turler].sort((a, b) => b.ort - a.ort)[0];
      const gunler = GUNLER.map((g, i) => { const l = tumMedya.filter(x => new Date(x.zaman).getDay() === i); return { g, adet: l.length, ort: l.length ? Math.round(l.reduce((s, x) => s + (Number(x.goruntulenme) || 0), 0) / l.length) : 0 }; }).filter(x => x.adet);
      const enIyiGun = [...gunler].sort((a, b) => b.ort - a.ort)[0];
      const degisimYaz = (a, b) => { const x = rDegisim(a, b); return !x ? "" : x.yuzde === null ? ` (${x.fark > 0 ? "+" : ""}${rSayi(x.fark)})` : ` (${x.yuzde > 0 ? "+" : ""}${x.yuzde}%)`; };

      const vurgular = [
        { baslik: `${adet} ayda ${rSayi(goruntulenme)} görüntülenme`, metin: `Aylık ortalama ${rSayi(ort(goruntulenme))} görüntülenme ve ${rSayi(ort(erisim))} erişilen hesap.`, renk: "#2D5BFF" },
        aylar.length > 1 ? { baslik: "Dönem başı ve sonu", metin: `${ayYaz(ilk.ay)} ayında ${rSayi(ilk.goruntulenme)} olan aylık görüntülenme ${ayYaz(son.ay)} ayında ${rSayi(son.goruntulenme)} oldu${degisimYaz(son.goruntulenme, ilk.goruntulenme)}.`, renk: "#F25124" } : null,
        enIyiAy ? { baslik: `En güçlü ay: ${ayYaz(enIyiAy.ay)}`, metin: `${rSayi(enIyiAy.goruntulenme)} görüntülenme, ${rSayi(enIyiAy.erisim)} erişim, ${enIyiAy.paylasim} paylaşım.`, renk: "#7B3FF2" } : null,
        enCokEtk && enCokEtk.ay !== enIyiAy?.ay ? { baslik: `En çok etkileşim: ${ayYaz(enCokEtk.ay)}`, metin: `${rSayi(enCokEtk.etkilesim)} etkileşim alındı.`, renk: "#FF2E88" } : null,
        oran !== null ? { baslik: `Gönderi etkileşim oranı ${oranYaz(oran)}`, metin: `Dönem boyunca toplam ${rSayi(etkilesim)} etkileşim (beğeni, yorum, kaydetme, paylaşım).`, renk: "#2D5BFF" } : null,
        ilkTakipci != null && sonTakipci != null && takipciAylar[0]?.ay !== son.ay ? { baslik: `Takipçi ${rSayi(ilkTakipci)} → ${rSayi(sonTakipci)}`, metin: `${ayYaz(takipciAylar[0].ay)} sonundan bugüne ${sonTakipci - ilkTakipci > 0 ? "+" : ""}${rSayi(sonTakipci - ilkTakipci)} takipçi değişimi.`, renk: "#22B07D" } : { baslik: `${rSayi(sonTakipci)} takipçi`, metin: "Hesabın güncel takipçi sayısı.", renk: "#22B07D" },
        enIyi[0] ? { baslik: "Dönemin en çok izlenen içeriği", metin: `${turAdi(enIyi[0].tur)} · ${zamanYaz(enIyi[0].zaman).split(" · ")[0]} · ${rSayi(enIyi[0].goruntulenme)} görüntülenme.`, renk: "#E0A800" } : null,
        enIyiTur && turler.length > 1 ? { baslik: `En verimli format: ${turAdi(enIyiTur.t)}`, metin: `${enIyiTur.adet} paylaşımda ortalama ${rSayi(enIyiTur.ort)} görüntülenme.`, renk: "#FF2E88" } : null,
        enIyiGun && gunler.length > 1 && enIyiGun.adet > 2 ? { baslik: `En iyi gün: ${enIyiGun.g}`, metin: `${enIyiGun.g} günleri yapılan ${enIyiGun.adet} paylaşım ortalama ${rSayi(enIyiGun.ort)} görüntülenme aldı.`, renk: "#14B8A6" } : null,
      ];
      const kpi = [
        { etiket: "Takipçi", deger: sonTakipci, renk: "#22B07D" },
        { etiket: "Toplam görüntülenme", deger: goruntulenme, renk: "#2D5BFF" },
        { etiket: "Toplam erişim", deger: erisim, renk: "#F25124" },
        { etiket: "Toplam etkileşim", deger: etkilesim, renk: "#7B3FF2" },
        { etiket: "Paylaşım", deger: paylasim, renk: "#FF2E88" },
        { etiket: "Beğeni", deger: T_("begeni"), renk: "#EF4444" },
        { etiket: "Kaydetme", deger: T_("kaydetme"), renk: "#F59E0B" },
        { etiket: "Profil ziyareti", deger: profilVar ? profil : null, renk: "#14B8A6" },
      ];
      const vurguAy = aylar.findIndex(o => o.ay === enIyiAy?.ay);
      const bolumler = [
        raporKapak({ ustYazi: `Instagram ${adet} aylık performans raporu`, baslik: client.name, altBaslik: `@${hesapBilgi.kullanici || ""} · ${donemYazi}`, foto, rozetler: [`${rSayi(sonTakipci)} takipçi`, `${paylasim} paylaşım`, `${rSayi(goruntulenme)} görüntülenme`, `${rSayi(etkilesim)} etkileşim`] }),
        raporKPI(kpi, 4),
        raporBolum("Öne çıkanlar", raporVurgular(vurgular)),
        aylar.length > 1 ? raporBolum("Aylara göre gelişim", raporIkili(
          raporKutu("Görüntülenme ve erişim", grafikCizgi({ etiketler: ayEt, seriler: [{ ad: "Görüntülenme", degerler: aylar.map(o => o.goruntulenme), renk: "#2D5BFF" }, { ad: "Erişim", degerler: aylar.map(o => o.erisim), renk: "#F25124" }], yukseklik: 190, genislik: 330 })),
          raporKutu("Etkileşim", grafikCubuk({ etiketler: ayEt, seriler: [{ ad: "Etkileşim", degerler: aylar.map(o => o.etkilesim), renk: "#7B3FF2" }], yukseklik: 190, genislik: 330, vurgu: aylar.findIndex(o => o.ay === enCokEtk?.ay) })))
          + raporIkili(
            raporKutu("Aylık paylaşım sayısı", grafikCubuk({ etiketler: ayEt, seriler: [{ ad: "Paylaşım", degerler: aylar.map(o => o.paylasim), renk: "#FF2E88" }], yukseklik: 170, genislik: 330 })),
            takipciAylar.length > 1 ? raporKutu("Takipçi", grafikCizgi({ etiketler: ayEt, seriler: [{ ad: "Takipçi", degerler: aylar.map(o => o.takipci ?? null), renk: "#22B07D" }], yukseklik: 170, genislik: 330, sifirdan: false }))
              : profilVar ? raporKutu("Profil ziyareti", grafikCubuk({ etiketler: ayEt, seriler: [{ ad: "Profil ziyareti", degerler: aylar.map(o => o.profil ?? 0), renk: "#14B8A6" }], yukseklik: 170, genislik: 330, vurgu: vurguAy })) : ""), `${donemYazi}`) : "",
        raporBolum("Ay ay sonuçlar", raporTablo(["Ay", "Paylaşım", "Görüntülenme", "Erişim", "Etkileşim", "Beğeni", "Yorum", "Kaydetme", "Profil ziyareti", ...(yeniVar ? ["Yeni takipçi", "Ayrılan"] : [])],
          [...aylar.map(o => [ayYaz(o.ay), rSayi(o.paylasim), rSayi(o.goruntulenme), rSayi(o.erisim), rSayi(o.etkilesim), rSayi(o.begeni), rSayi(o.yorum), rSayi(o.kaydetme), o.profil == null ? "—" : rSayi(o.profil), ...(yeniVar ? [o.yeniTakipci == null ? "—" : rSayi(o.yeniTakipci), o.ayrilan == null ? "—" : rSayi(o.ayrilan)] : [])]),
            [{ html: "<b>Toplam</b>" }, rSayi(paylasim), rSayi(goruntulenme), rSayi(erisim), rSayi(etkilesim), rSayi(T_("begeni")), rSayi(T_("yorum")), rSayi(T_("kaydetme")), profilVar ? rSayi(profil) : "—", ...(yeniVar ? [rSayi(yeni), rSayi(ayrilan)] : [])]],
          ["sol", "sag", "sag", "sag", "sag", "sag", "sag", "sag", "sag", "sag", "sag"])),
        tumMedya.length ? raporBolum("İçerik analizi", raporIkili(
          raporKutu("Etkileşim dağılımı", grafikHalka({ dilimler: [{ ad: "Beğeni", deger: T_("begeni"), renk: "#EF4444" }, { ad: "Yorum", deger: T_("yorum"), renk: "#8B5CF6" }, { ad: "Kaydetme", deger: T_("kaydetme"), renk: "#F59E0B" }, { ad: "Paylaşım", deger: T_("paylasimSayisi"), renk: "#06B6D4" }], merkez: rKisa(etkilesim), merkezAlt: "etkileşim" })),
          raporKutu("İçerik türlerine göre ortalama görüntülenme", turler.length ? grafikYatayCubuk({ satirlar: turler.map((x, i) => ({ ad: turAdi(x.t), alt: `${x.adet} paylaşım · ${rSayi(x.etk)} etkileşim`, deger: x.ort, renk: RAPOR_PALET[i % RAPOR_PALET.length] })) }) : "<div class='r-kucuk'>Paylaşım yok</div>"))
          + (gunler.length > 1 ? raporKutu("Haftanın günlerine göre ortalama görüntülenme", grafikCubuk({ etiketler: gunler.map(x => x.g), seriler: [{ ad: "Ortalama görüntülenme", degerler: gunler.map(x => x.ort), renk: "#2D5BFF" }], yukseklik: 170 })) : "")) : "",
        aktifS ? raporBolum("Takipçilerinizin aktif saatleri", raporKutu(`En yoğun: ${aktifS.yogun.metin}`, grafikCubuk({ etiketler: aktifS.v.saatler.map((_, i) => ikiHane(i)), seriler: [{ ad: "Çevrimiçi takipçi (ortalama)", degerler: aktifS.v.saatler.map(x => x || 0), renk: "#2D5BFF" }], yukseklik: 170, degerGoster: false })), `Son ${aktifS.v.gun} günün ortalaması, Türkiye saati`) : "",
        enIyi.length ? raporBolum("Dönemin en iyi içerikleri", raporTablo(["", "Tarih", "Tür", "Açıklama", "Görüntülenme", "Erişim", "Beğeni", "Yorum", "Kaydetme"], enIyi.map((x, i) => [{ html: kucukler[i] ? `<img src="${kucukler[i]}" alt="">` : "" }, zamanYaz(x.zaman).split(" · ")[0], turAdi(x.tur), (x.aciklama || "").slice(0, 70), rSayi(x.goruntulenme), rSayi(x.erisim), rSayi(x.begeni), rSayi(x.yorum), rSayi(x.kaydetme)]), ["sol", "sol", "sol", "sol", "sag", "sag", "sag", "sag", "sag"]), "Görüntülenmeye göre ilk 10") : "",
        `<div class="r-kucuk">Veriler Instagram'dan ${new Date().toLocaleDateString("tr-TR")} tarihinde alındı. Erişim aylık değerlerin toplamıdır (aynı kişi farklı aylarda tekrar sayılabilir). ${son.ay === kacay(0) ? "Son ay henüz bitmediği için o ayın değerleri bugüne kadardır." : ""}</div>`,
      ];
      const html = raporHTML({ baslik: `${client.name} · Instagram ${adet} aylık rapor`, altNot: `${kacis(client.name)} · Instagram ${adet} aylık rapor · ${kacis(donemYazi)}`, bolumler });
      if (asPdf) downloadPdfFromHTML(html, `${client.name}-Instagram-${adet}-Aylik-Rapor-${ay}.pdf`); else openPrintWindow(html);
    } catch (e) { swalAlert("Dönem raporu hazırlanamadı: " + e.message); }
    setDonemDurum("");
  };

  return <div>
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
      <div style={{ width: 180 }}><Select value={ay} onChange={e => setAy(e.target.value)}>{Array.from({ length: 12 }, (_, i) => kacay(i)).map(a => <option key={a} value={a}>{ayYaz(a)}</option>)}</Select></div>
      {hesaplar.length > 1 && <div style={{ width: 220 }}><Select value={hesap} onChange={e => setHesap(e.target.value)}>{hesaplar.map(h => <option key={h.id} value={h.birincil ? "" : h.id}>@{h.kullanici || h.id}</option>)}</Select></div>}
      <Btn onClick={async () => { await getir(true); setDonemTur(t => t + 1); }} disabled={yukleniyor || !!donemBekle}>{yukleniyor ? "Alınıyor… (20-30 sn sürebilir)" : "Yenile"}</Btn>
      {veri?.onbellek && <span style={{ fontSize: 11, color: T.textMuted }}>Son güncelleme {new Date(veri.onbellek).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</span>}
      <div style={{ flex: 1 }} />
      {veri?.bagli && donem === 1 && <><Btn onClick={() => rapor(false)} disabled={yukleniyor || raporBusy}>🖨️ Yazdır</Btn>
        <Btn variant="primary" onClick={() => rapor(true)} disabled={yukleniyor || raporBusy}>{raporBusy ? "Rapor hazırlanıyor…" : "📊 PDF Rapor"}</Btn></>}
      {veri?.bagli && donem > 1 && <><Btn onClick={() => donemRaporu(false)} disabled={!donemV || !!donemDurum}>🖨️ Yazdır</Btn>
        <Btn variant="primary" onClick={() => donemRaporu(true)} disabled={!donemV || !!donemDurum}>{donemDurum || `📊 ${donem} aylık PDF`}</Btn></>}
    </div>
    {veri?.bagli && <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
      {[1, 3, 6, 9, 12].map(n => <Btn key={n} variant={donem === n ? "primary" : "ghost"} onClick={() => setDonem(n)} style={{ fontSize: 12, padding: "6px 12px" }}>{n === 1 ? "Aylık" : `${n} aylık`}</Btn>)}
      {donemBekle && <span role="status" style={{ fontSize: 12, color: T.textMuted, marginLeft: 6 }}>{donemBekle} İlk açılışta birkaç dakika sürebilir.</span>}
    </div>}
    {donemHata && <div style={{ fontSize: 12.5, color: T.redText, background: T.redDim, padding: "10px 12px", borderRadius: 10, marginBottom: 12 }}>Dönem istatistikleri alınamadı: {donemHata}</div>}
    {hata && <div style={{ fontSize: 12.5, color: T.redText, background: T.redDim, padding: "10px 12px", borderRadius: 10, marginBottom: 12 }}>İstatistikler alınamadı: {hata}</div>}
    {veri && !veri.bagli && <div style={{ fontSize: 13, color: T.textSecondary, padding: 16, background: T.bgInput, borderRadius: 12 }}>Bu müşterinin Instagram hesabı henüz bağlı değil. Paylaşım Planlayıcı → Instagram hesapları sekmesinden bağlayın.</div>}
    {veri?.bagli && (donem === 1 || donemV) && <>
      <div style={{ fontSize: 12, color: T.textSecondary, marginBottom: 10 }}>@{veri.hesap?.kullanici} · {donem === 1 ? ayYaz(ay) : `${ayYaz(donemV.aylar[0].ay)} – ${ayYaz(donemV.aylar[donemV.aylar.length - 1].ay)}`}{donem > 1 && donemV.eksikAy > 0 ? " · bazı ayların verisi alınamadı" : ""}{donem > 1 && donemV.onceki ? ` · oklar önceki ${donem} aya göre` : ""}</div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit,minmax(${donem > 1 ? 170 : 140}px,1fr))`, gap: 10, marginBottom: 16 }}>
        {donem > 1 ? donemKutulari(donemV).map(([l, v, sm, on]) => { const f = on > 0 && sm != null ? Math.round((sm / on - 1) * 100) : null; return <StatCard key={l} label={l} value={sayiYaz(v)} sub={f !== null ? <span style={{ color: f > 0 ? T.greenText : f < 0 ? T.redText : T.textMuted, fontWeight: 700 }}>{f > 0 ? "▲ +" : f < 0 ? "▼ " : "• "}{f}% önceki {donem} aya göre</span> : undefined} />; }) : ozet_.map(([l, v]) => { const d = okYazi(degisim(DEGISIM_ANAHTARI[l])); return <StatCard key={l} label={l} value={sayiYaz(v)} sub={d ? <span style={{ color: d.renk, fontWeight: 700 }}>{d.metin}</span> : (buAyOz && !oncekiOz?.veriVar && ozetEksik > 0 ? "önceki ay hesaplanıyor…" : undefined)} />; })}
      </div>
      <AktifSaatler client={client} ig={hesap} />
      <IzlenmeKarnesi client={client} ig={hesap} ay={ay} medya={gMedya} ozet={ozet} eksik={donem > 1 ? 0 : ozetEksik} donem={donem > 1 ? donemV : null} />
      <IcerikAnaliz client={client} hesap={hesap} currentStaff={currentStaff} />
      {donem > 1 ? <AylikGrafik aylar={donemV.aylar} secili={ay} eksik={0} /> : ozet && ozet.some(o => o.veriVar) && <AylikGrafik aylar={ozet} secili={ay} eksik={ozetEksik} />}
      {donem > 1 ? (donemV.gunler.length > 0 && donemV.gunler.length <= 100 && <TakipciGrafik gunler={donemV.gunler} />) : tk.kayitVar ? <TakipciGrafik gunler={tk.gunler} /> : <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 14 }}>Takipçi hareketi (yeni / bırakan) her gece kaydedilir; ilk kayıttan sonra burada günlük grafik görünür.</div>}
      <MusteriReklamlari client={client} ay={ay} adet={donem} onVeri={setReklamlar} />
      <div style={{ overflowX: "auto", border: `1px solid ${T.border}`, borderRadius: 12 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, minWidth: 760 }}>
          <thead><tr style={{ background: T.bgSurface }}>{["", "Tarih", "Tür", "Açıklama", "Görüntülenme", "Erişim", "Beğeni", "Yorum", "Kaydetme", "Paylaşım"].map((b, i) => <th key={i} style={{ padding: "8px 8px", textAlign: i > 3 ? "right" : "left", color: T.textSecondary, fontSize: 11 }}>{b}</th>)}</tr></thead>
          <tbody>
            {gMedya.length === 0 && <tr><td colSpan={10} style={{ padding: 14, color: T.textMuted }}>{donem === 1 ? "Bu ay" : "Bu dönemde"} paylaşım yok.</td></tr>}
            {(tumListe ? gMedya : gMedya.slice(0, 50)).map(x => <tr key={x.id} style={{ borderTop: `1px solid ${T.border}` }}>
              <td style={{ padding: 6 }}>{x.gorsel ? <img src={x.gorsel} alt="" loading="lazy" onError={e => { e.currentTarget.style.visibility = "hidden"; }} style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 6 }} /> : null}</td>
              <td style={{ padding: 6, whiteSpace: "nowrap", color: T.textPrimary }}>{zamanYaz(x.zaman)}</td>
              <td style={{ padding: 6, color: T.textPrimary }}>{turAdi(x.tur)}</td>
              <td style={{ padding: 6, color: T.textMuted, maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.baglanti ? <a href={x.baglanti} target="_blank" rel="noreferrer" style={{ color: T.textMuted }}>{x.aciklama || "Paylaşımı aç"}</a> : x.aciklama}</td>
              {["goruntulenme", "erisim", "begeni", "yorum", "kaydetme", "paylasim"].map(k => <td key={k} style={{ padding: 6, textAlign: "right", color: T.textPrimary, fontWeight: 600 }}>{sayiYaz(x[k])}</td>)}
            </tr>)}
          </tbody>
        </table>
      </div>
      {!tumListe && gMedya.length > 50 && <div style={{ marginTop: 10, textAlign: "center" }}><Btn onClick={() => setTumListe(true)}>Tümünü göster ({gMedya.length} paylaşım)</Btn></div>}
    </>}
  </div>;
}

// Dönem toplamları: [etiket, gösterilen, karşılaştırılan, önceki dönem]
function donemKutulari({ aylar, onceki, hesap, gunler }) {
  const topla = (l, k) => l && l.some(o => o[k] != null) ? l.reduce((s, o) => s + (Number(o[k]) || 0), 0) : null;
  const t = (ad, k) => { const v = topla(aylar, k); return [ad, v, v, topla(onceki, k)]; };
  // Net değişim günlük arşivdeki ilk ve son toplamdan (arşiv dönemden kısaysa başladığı gün yazılır)
  const kayit = gunler.filter(g => g.takipci != null).sort((a, b) => a.gun.localeCompare(b.gun));
  const net = kayit.length > 1 ? kayit[kayit.length - 1].takipci - kayit[0].takipci : null;
  // Arşiv dönemden sonra başladıysa etikete başlangıç günü yazılır
  const bas = (ad, g) => g && g.slice(0, 7) > aylar[0].ay || (g && Number(g.slice(8, 10)) > 1) ? `${ad} (${g.slice(8, 10)}.${g.slice(5, 7)} sonrası)` : ad;
  const netAd = bas("Net değişim", net !== null ? kayit[0].gun : null);
  const yeniAd = bas("Yeni takipçi", gunler.filter(g => g.yeni != null).map(g => g.gun).sort()[0]);
  return [["Takipçi", hesap.takipci ?? null], [yeniAd, topla(aylar, "yeniTakipci")], ["Bırakan", topla(aylar, "ayrilan")], [netAd, net],
    t("Paylaşım", "paylasim"), t("Görüntülenme", "goruntulenme"), t("Erişim (aylar toplamı)", "erisim"), t("Beğeni", "begeni"), t("Yorum", "yorum"), t("Kaydetme", "kaydetme"), t("Paylaşım (gönderim)", "paylasimSayisi"), t("Profil ziyareti", "profil")];
}

// Takipçilerin aktif saatleri (Instagram, son 30 gün). Aynı hesap için oturumda bir kez sorulur.
const aktifSaatBellek = new Map();
function aktifSaatAl(clientId, ig) {
  const k = `${clientId}#${ig || ""}`;
  if (!aktifSaatBellek.has(k)) {
    const p = panelFetch(`/.netlify/functions/planlayici?islem=aktif-saat&client=${clientId}${ig ? `&ig=${ig}` : ""}`)
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Hata ${r.status}`); return j; });
    p.catch(() => aktifSaatBellek.delete(k));
    aktifSaatBellek.set(k, p);
  }
  return aktifSaatBellek.get(k);
}
const saatAraligi = (s) => `${ikiHane(s)}:00–${ikiHane((s + 1) % 24)}:00`;
// En yoğun 3 saat; art arda geliyorsa tek aralık olarak yazılır ("20:00–23:00")
function yogunSaatler(saatler) {
  const ilk3 = (saatler || []).map((n, s) => ({ n: n || 0, s })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 3).map(x => x.s);
  if (!ilk3.length) return null;
  const bas = ilk3.find(s => ilk3.every((_, i) => ilk3.includes((s + i) % 24)));
  const sirali = bas === undefined ? [...ilk3].sort((a, b) => a - b) : ilk3.map((_, i) => (bas + i) % 24);
  return { saatler: sirali, metin: bas === undefined ? sirali.map(saatAraligi).join(", ") : `${ikiHane(bas)}:00–${ikiHane((bas + ilk3.length) % 24)}:00` };
}
// Yoğun saatte ya da en çok 1 saat öncesinde mi
const yogunaDenkMi = (yogun, saat) => !!yogun && yogun.saatler.some(s => s === saat || s === (saat + 1) % 24);
function useAktifSaat(clientId, ig, acik = true) {
  const [d, setD] = useState({ v: null, hata: "" });
  useEffect(() => {
    let iptal = false; setD({ v: null, hata: "" });
    if (!clientId || !acik) return;
    aktifSaatAl(clientId, ig).then(v => { if (!iptal) setD({ v, hata: "" }); }).catch(e => { if (!iptal) setD({ v: null, hata: e.message }); });
    return () => { iptal = true; };
  }, [clientId, ig, acik]);
  return { ...d, yogun: yogunSaatler(d.v?.saatler) };
}

export function AktifSaatler({ client, ig = "", ozet = false }) {
  const { v, hata, yogun } = useAktifSaat(client.id, ig);
  const [kopya, setKopya] = useState(false);
  if (ozet && !yogun) return null; // Özet sekmesinde yalnız veri varsa görünür
  const saatler = v?.saatler || [], enCok = Math.max(1, ...saatler.map(x => x || 0));
  const kopyala = async () => {
    try { await navigator.clipboard.writeText(`Merhaba, Instagram takipçilerinizin en aktif olduğu saatler ${yogun.metin}. Bu bilgi Instagram'ın son ${v.gun} günlük verisinden alındı. Paylaşım saatlerinizi belirlerken bunu dikkate alıyoruz.`); setKopya(true); setTimeout(() => setKopya(false), 1500); }
    catch (e) { swalAlert("Kopyalanamadı."); }
  };
  return <div style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: 14, marginBottom: 14 }}>
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: 200 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: T.textPrimary }}>🕒 Takipçilerin aktif saatleri</div>
        <div style={{ fontSize: 12, color: T.textMuted, marginTop: 4 }}>{hata ? `Aktif saatler alınamadı: ${hata}` : !v ? "Alınıyor…" : !yogun ? "Instagram bu hesap için aktif saat verisi vermedi (100 takipçinin altındaki hesaplarda verilmez)." : <>En yoğun: <b style={{ color: T.textPrimary, fontSize: 15 }}>{yogun.metin}</b> · {v.gun} günün ortalaması, Türkiye saati</>}</div>
      </div>
      {yogun && <Btn onClick={kopyala}>{kopya ? "✓ Kopyalandı" : "Müşteri için kopyala"}</Btn>}
    </div>
    {yogun && !ozet && <>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 120, marginTop: 12 }}>
        {saatler.map((n, s) => { const y = yogun.saatler.includes(s); return <div key={s} title={`${saatAraligi(s)}: ortalama ${sayiYaz(n)} takipçi çevrimiçi`} style={{ flex: 1, height: `${Math.max(2, (n || 0) / enCok * 100)}%`, background: y ? "#F25124" : "#2D5BFF", opacity: y ? 1 : 0.55, borderRadius: "4px 4px 0 0" }} />; })}
      </div>
      <div style={{ display: "flex", gap: 3, marginTop: 4 }}>{saatler.map((_, s) => <div key={s} style={{ flex: 1, textAlign: "center", fontSize: 10, color: T.textMuted }}>{s % 3 === 0 ? ikiHane(s) : ""}</div>)}</div>
    </>}
  </div>;
}

// İzlenme karnesi: Instagram'ın öneride baktığı davranışlar, müşterinin kendi önceki aylarıyla karşılaştırılır
// (genel geçer bir "iyi oran" yoktur, uydurulmaz). Oranlar gönderilerin kendi erişimine göredir.
function IzlenmeKarnesi({ client, ig, ay, medya, ozet, eksik, donem = null }) {
  const { yogun } = useAktifSaat(client.id, ig);
  const akis = medya.filter(x => x.tur !== "story");
  if (!akis.length) return null;
  const t = (k) => akis.reduce((s, x) => s + (Number(x[k]) || 0), 0);
  const erisim = t("erisim");
  const onceki = (donem ? donem.onceki || [] : (ozet || []).filter(o => o.veriVar && o.ay < ay)).filter(o => o.gonderiErisim > 0);
  const oE = onceki.reduce((s, o) => s + o.gonderiErisim, 0), oOran = (k) => oE ? onceki.reduce((s, o) => s + (o[k] || 0), 0) / oE * 1000 : null;
  const oran = (k) => erisim ? t(k) / erisim * 1000 : null;
  const gunSayisi = (y, m) => new Date(y, m, 0).getDate();
  const gecenGun = (a) => { const [y, m] = a.split("-").map(Number); return a === kacay(0) ? new Date().getDate() : gunSayisi(y, m); };
  const gecen = donem ? donem.aylar.reduce((s, o) => s + gecenGun(o.ay), 0) : gecenGun(ay);
  const haftalik = medya.length / gecen * 7;
  const oGun = onceki.reduce((s, o) => { const [y, m] = o.ay.split("-").map(Number); return s + gunSayisi(y, m); }, 0);
  const izl = akis.filter(x => x.izlemeSn > 0), izlTop = izl.reduce((s, x) => s + (Number(x.goruntulenme) || 1), 0);
  const denk = yogun ? akis.filter(x => yogunaDenkMi(yogun, new Date(x.zaman).getHours())).length : 0;
  const sy = (n) => n === null ? "—" : n.toLocaleString("tr-TR", { maximumFractionDigits: 1 });
  const satirlar = [
    { ad: "Arkadaşa gönderme", deger: sy(oran("paylasim")), birim: "her 1.000 kişide", simdi: oran("paylasim"), once: oOran("paylasimSayisi"), ne: "Yeni kişilere ulaşmada en etkili davranışlardan biri. “Bunu ona da atayım” dedirten içerik yapın: yerel bilgi, komik durum, işe yarar ipucu." },
    izl.length ? { ad: "Reels izlenme süresi", deger: sy(izl.reduce((s, x) => s + x.izlemeSn * (Number(x.goruntulenme) || 1), 0) / izlTop), birim: "saniye, ortalama", ne: "İlk 3 saniyede sonucu ya da en ilginç kareyi gösterin; logo ve selamlamayla başlamayın. Boş saniyeleri kesin." } : null,
    { ad: "Beğeni", deger: sy(oran("begeni")), birim: "her 1.000 kişide", simdi: oran("begeni"), once: oOran("begeni"), ne: "Mevcut takipçiye daha çok görünmeyi destekler. İnsan yüzü, gerçek mekân ve net bir konu deneyin." },
    { ad: "Kaydetme", deger: sy(oran("kaydetme")), birim: "her 1.000 kişide", simdi: oran("kaydetme"), once: oOran("kaydetme"), ne: "Tarif, liste, fiyat rehberi, adım adım anlatım gibi sonra bakılacak içerikler kaydedilir." },
    { ad: "Paylaşım sıklığı", deger: sy(haftalik), birim: "haftada", simdi: haftalik, once: oGun ? onceki.reduce((s, o) => s + o.paylasim, 0) / oGun * 7 : null, ne: "Bir hafta yoğun, bir hafta boş yerine haftaya eşit dağıtın." },
    yogun ? { ad: "Doğru saatte paylaşım", deger: `${denk}/${akis.length}`, birim: `paylaşım ${yogun.metin} arasında ya da 1 saat öncesinde`, ne: "Saat tek başına izlenme getirmez; iyi içeriğin ilk ilgisini hızlandırabilir. Önemli paylaşımları bu aralığa koyun." } : null,
  ].filter(Boolean);
  return <div style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: 14, marginBottom: 14 }}>
    <div style={{ fontSize: 13, fontWeight: 700, color: T.textPrimary }}>🚀 İzlenme karnesi · {donem ? `${donem.aylar.length} ay` : ayYaz(ay)}</div>
    <div style={{ fontSize: 12, color: T.textMuted, margin: "4px 0 12px", lineHeight: 1.5 }}>Instagram'ın içeriği başkalarına önerirken baktığı davranışlar. {donem ? (donem.onceki ? "Oklar bu müşterinin önceki aynı uzunluktaki dönemine göre" : "Dönemin ortalaması") : "Oklar bu müşterinin önceki aylarına göre"}{eksik > 0 ? " (önceki aylar hesaplanıyor)" : ""}. Reklam verilen paylaşımlar oranları düşürebilir.</div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(240px,100%),1fr))", gap: 10 }}>
      {satirlar.map(x => { const f = x.once > 0 && x.simdi !== null ? Math.round((x.simdi / x.once - 1) * 100) : null; return <div key={x.ad} style={{ background: T.bgInput, borderRadius: 10, padding: 12 }}>
        <div style={{ fontSize: 12, color: T.textSecondary }}>{x.ad}</div>
        <div style={{ marginTop: 3 }}><b style={{ fontSize: 19, color: T.textPrimary }}>{x.deger}</b> <span style={{ fontSize: 11.5, color: T.textMuted }}>{x.birim}</span></div>
        {f !== null && <div style={{ fontSize: 11.5, fontWeight: 700, marginTop: 2, color: Math.abs(f) < 10 ? T.textMuted : f > 0 ? T.greenText : T.redText }}>{Math.abs(f) < 10 ? "• öncekiyle aynı düzeyde" : `${f > 0 ? "▲ %" : "▼ %"}${Math.abs(f)} ${donem ? "önceki döneme" : "önceki aylara"} göre`}</div>}
        <div style={{ fontSize: 11.5, color: T.textSecondary, marginTop: 6, lineHeight: 1.5 }}>{x.ne}</div>
      </div>; })}
    </div>
  </div>;
}

// Planlama penceresinde: seçilen türe göre "daha çok izlenme" kontrolü. Yalnız hatırlatır, planlamayı engellemez.
function IzlenmeKontrol({ form, olculer, yogun }) {
  const reels = form.icerik_turu === "reels" || (form.icerik_turu === "post" && olculer.some(o => o?.sure));
  const etiket = (form.aciklama.match(/#[\p{L}\p{N}_]+/gu) || []).length;
  const saat = form.saat ? Number(form.saat.slice(0, 2)) : null;
  const uyar = [
    yogun && saat !== null && !yogunaDenkMi(yogun, saat) && `Seçilen saat (${form.saat}) takipçilerin en yoğun olduğu ${yogun.metin} aralığının dışında.`,
    form.icerik_turu !== "story" && etiket > 5 && `${etiket} etiket var. Konuyla ilgili en çok 5 etiket yeterli; fazlası izlenme getirmez.`,
    reels && olculer.some(o => o?.sure > 180) && "Video 3 dakikadan uzun; Instagram uzun Reels'i yeni kişilere önermeyebilir.",
    olculer.some(o => o?.sure && Math.min(o.en, o.boy) < 720) && "Video çözünürlüğü düşük; Instagram düşük çözünürlüklü videoyu daha az gösterir.",
  ].filter(Boolean);
  const liste = form.icerik_turu === "story" ? ["Anket, soru ya da mesaj çağrısı var mı?", "İlk karede ne anlatıldığı belli mi?"]
    : [reels ? "İlk 3 saniyede en ilginç an ya da sonuç görünüyor mu?" : "İlk görselde konu tek bakışta anlaşılıyor mu?", reels && "Sessiz izleyen anlıyor mu? (ekranda yazı)", reels && "Ses ya da müzik var mı? Sessiz video daha az gösterilir.", "Başka uygulamanın logosu (TikTok, CapCut) yok, değil mi?", "Birinin arkadaşına göndermek isteyeceği bir şey var mı?"].filter(Boolean);
  return <div style={{ fontSize: 11.5, lineHeight: 1.6, padding: "10px 12px", borderRadius: 9, background: T.bgInput, color: T.textSecondary, marginBottom: 10 }}>
    <b style={{ color: T.textPrimary }}>🚀 Daha çok izlenme için</b>
    {uyar.map(u => <div key={u} style={{ color: T.amberText || T.textPrimary, fontWeight: 600 }}>⚠ {u}</div>)}
    {liste.map(l => <div key={l}>• {l}</div>)}
  </div>;
}

// Son aylar çubuk grafiği: ölçü seçilir, seçili ay vurgulanır, her çubuğun üstünde önceki aya göre ok
const OLCULER = [["goruntulenme", "Görüntülenme"], ["erisim", "Erişim"], ["etkilesim", "Etkileşim"], ["paylasim", "Paylaşım sayısı"], ["profil", "Profil ziyareti"], ["takipci", "Takipçi"]];
function AylikGrafik({ aylar, secili, eksik }) {
  const [olcu, setOlcu] = useState("goruntulenme");
  const W = 760, H = 190, padL = 16, padR = 16, padT = 34, padB = 26;
  const n = aylar.length, adim = (W - padL - padR) / n, bw = Math.min(70, adim * 0.6);
  const deger = (o) => (o.veriVar && o[olcu] != null) ? Number(o[olcu]) : null;
  const vals = aylar.map(deger).filter(v => v != null);
  const max = Math.max(1, ...vals), min = olcu === "takipci" ? Math.min(...vals) : 0;
  const yuk = (v) => max === min ? (H - padT - padB) * 0.6 : ((v - min) / (max - min)) * (H - padT - padB - 10) + 6;
  const kisa = (n0) => n0 >= 1e6 ? (n0 / 1e6).toFixed(1).replace(".0", "") + "M" : n0 >= 1e3 ? (n0 / 1e3).toFixed(n0 >= 1e4 ? 0 : 1).replace(".0", "") + "B" : String(n0);
  return <div style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: 12, marginBottom: 14, background: T.bgCard }}>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: T.textPrimary, marginRight: 6 }}>Son {n} ay</span>
      {OLCULER.map(([k, l]) => <button key={k} onClick={() => setOlcu(k)} style={{ fontSize: 11, fontWeight: 700, padding: "4px 10px", borderRadius: 8, cursor: "pointer", border: `1px solid ${olcu === k ? T.amber : T.border}`, background: olcu === k ? T.amber : "transparent", color: olcu === k ? T.white : T.textSecondary }}>{l}</button>)}
      {eksik > 0 && <span style={{ fontSize: 11, color: T.textMuted, marginLeft: "auto" }}>{eksik} ay daha hesaplanıyor…</span>}
    </div>
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
      <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke={T.border} />
      {aylar.map((o, i) => {
        const v = deger(o), x = padL + i * adim + (adim - bw) / 2;
        const h = v == null ? 0 : yuk(v), y = H - padB - h;
        const onceki = i > 0 ? deger(aylar[i - 1]) : null;
        const fark = (v != null && onceki != null) ? v - onceki : null;
        const yuzde = (fark != null && onceki) ? Math.round((fark / onceki) * 100) : null;
        const renk = fark == null ? T.textMuted : fark > 0 ? (T.greenText || "#2DBE6C") : fark < 0 ? (T.redText || "#E5484D") : T.textMuted;
        const [yy, mm] = o.ay.split("-").map(Number);
        return <g key={o.ay}>
          <title>{`${AYLAR[mm - 1]} ${yy}: ${v == null ? "veri yok" : sayiYaz(v)}${fark != null ? ` (${fark > 0 ? "+" : ""}${sayiYaz(fark)})` : ""}`}</title>
          {v == null ? <rect x={x} y={H - padB - 4} width={bw} height={4} fill={T.border} rx={2} /> : <rect x={x} y={y} width={bw} height={h} fill={o.ay === secili ? T.amber : (T.blueText || "#4D8DFF")} opacity={o.ay === secili ? 1 : 0.55} rx={4} />}
          {v != null && <text x={x + bw / 2} y={y - 6} fontSize={11} fontWeight={700} textAnchor="middle" fill={T.textPrimary}>{kisa(v)}</text>}
          {fark != null && <text x={x + bw / 2} y={y - 19} fontSize={10} fontWeight={700} textAnchor="middle" fill={renk}>{fark > 0 ? "▲" : fark < 0 ? "▼" : "•"} {yuzde != null ? `${yuzde > 0 ? "+" : ""}${yuzde}%` : (fark > 0 ? "+" : "") + kisa(fark)}</text>}
          <text x={x + bw / 2} y={H - 8} fontSize={10.5} textAnchor="middle" fill={o.ay === secili ? T.textPrimary : T.textMuted} fontWeight={o.ay === secili ? 700 : 400}>{AYLAR[mm - 1].slice(0, 3)} {String(yy).slice(2)}</text>
        </g>;
      })}
    </svg>
    {olcu === "takipci" && <div style={{ fontSize: 10.5, color: T.textMuted, marginTop: 4 }}>Takipçi sayısı geçmiş aylar için ancak günlük arşiv tutulduğu aylarda ay sonu değeridir; arşiv 31.10.2026'dan itibaren tutulur.</div>}
  </div>;
}

// Günlük yeni / bırakan takipçi çubukları (yeşil yukarı, kırmızı aşağı) ve toplam takipçi çizgisi
function TakipciGrafik({ gunler }) {
  const g = gunler || [];
  if (!g.length) return null;
  const W = 760, H = 150, pad = 28, n = g.length, bw = Math.max(4, (W - pad * 2) / n - 2);
  const maxBar = Math.max(1, ...g.map(x => Math.max(x.yeni || 0, x.ayrilan || 0)));
  const tks = g.filter(x => x.takipci != null);
  const tMin = tks.length ? Math.min(...tks.map(x => x.takipci)) : 0, tMax = tks.length ? Math.max(...tks.map(x => x.takipci)) : 1;
  const mid = H / 2;
  const x = (i) => pad + i * ((W - pad * 2) / n) + 1;
  const cizgi = tks.map(x0 => { const i = g.indexOf(x0); const y = tMax === tMin ? mid : (H - pad) - ((x0.takipci - tMin) / (tMax - tMin)) * (H - pad * 2); return `${x(i) + bw / 2},${y}`; }).join(" ");
  return <div style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: 12, marginBottom: 14, background: T.bgCard }}>
    <div style={{ display: "flex", gap: 14, fontSize: 11, color: T.textSecondary, marginBottom: 6 }}>
      <span><span style={{ display: "inline-block", width: 10, height: 10, background: T.green || "#2DBE6C", borderRadius: 2, marginRight: 4 }} />Yeni takipçi</span>
      <span><span style={{ display: "inline-block", width: 10, height: 10, background: T.redText || "#E5484D", borderRadius: 2, marginRight: 4 }} />Bırakan</span>
      {tks.length > 1 && <span><span style={{ display: "inline-block", width: 14, height: 2, background: T.amber, marginRight: 4, verticalAlign: "middle" }} />Toplam takipçi ({sayiYaz(tMin)}–{sayiYaz(tMax)})</span>}
    </div>
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
      <line x1={pad} y1={mid} x2={W - pad} y2={mid} stroke={T.border} />
      {g.map((d, i) => { const up = ((d.yeni || 0) / maxBar) * (mid - pad), dn = ((d.ayrilan || 0) / maxBar) * (mid - pad); return <g key={d.gun}>
        <title>{`${d.gun}: +${d.yeni ?? 0} / -${d.ayrilan ?? 0}${d.takipci != null ? ` · toplam ${d.takipci}` : ""}`}</title>
        <rect x={x(i)} y={mid - up} width={bw} height={up} fill={T.green || "#2DBE6C"} rx={1} />
        <rect x={x(i)} y={mid} width={bw} height={dn} fill={T.redText || "#E5484D"} rx={1} />
      </g>; })}
      {tks.length > 1 && <polyline points={cizgi} fill="none" stroke={T.amber} strokeWidth={2} />}
      <text x={pad} y={H - 4} fontSize={10} fill={T.textMuted}>{g[0].gun.slice(8)}.{g[0].gun.slice(5, 7)}</text>
      <text x={W - pad} y={H - 4} fontSize={10} fill={T.textMuted} textAnchor="end">{g[n - 1].gun.slice(8)}.{g[n - 1].gun.slice(5, 7)}</text>
    </svg>
  </div>;
}
