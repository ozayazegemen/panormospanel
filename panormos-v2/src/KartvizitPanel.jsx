import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { supabase } from "./supabaseClient";
import { T, THEME } from "./theme";
import { KartvizitGorunum } from "./Kartvizit.jsx";

// Panel → Kartvizit: müşterilerin (ve bizim) dijital kartvizitleri.
// Her kartvizitin sabit bir adresi vardır (panormosmedya.com/k/<adres>); basılı karttaki QR kod o adresi açar.
// İçerik buradan değiştirilir; adres kaydedildikten sonra değiştirilemez, böylece basılmış QR kod hiç bozulmaz.

const SITE = "https://panormosmedya.com";
const kart = { background: T.bgCard, border: `1.5px solid ${T.cardBorder}`, borderRadius: 18, boxShadow: T.shadow, padding: 20, marginBottom: 18 };
const girdi = { width: "100%", background: T.bgInput, border: `1px solid ${T.border}`, borderRadius: 10, padding: "9px 11px", fontSize: 13.5, color: T.textPrimary, outline: "none", boxSizing: "border-box", fontFamily: "inherit" };
const izgara = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 };

function Dugme({ children, onClick, tur = "hayalet", disabled, title, style }) {
  const s = tur === "ana"
    ? { background: T.amber, color: "#fff", border: `1.5px solid ${THEME === "light" ? "#0E0E14" : T.amber}` }
    : tur === "tehlike"
      ? { background: "transparent", color: T.redText, border: `1px solid ${T.red}66` }
      : { background: "transparent", color: T.textSecondary, border: `1px solid ${T.border}` };
  return <button type="button" title={title} disabled={disabled} onClick={onClick} style={{ fontSize: 12.5, fontWeight: 700, padding: "7px 13px", borderRadius: 10, cursor: disabled ? "default" : "pointer", opacity: disabled ? .55 : 1, fontFamily: "inherit", ...s, ...style }}>{children}</button>;
}
function Alan({ etiket, children, genis, ipucu }) {
  return <label style={{ display: "block", gridColumn: genis ? "1 / -1" : undefined }}>
    <span style={{ display: "block", fontSize: 11, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: T.textSecondary, marginBottom: 5 }}>{etiket}</span>
    {children}
    {ipucu && <span style={{ display: "block", fontSize: 11.5, color: T.textMuted, marginTop: 4 }}>{ipucu}</span>}
  </label>;
}
function Baslik({ children, sag }) {
  return <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
    <div className="pm-baslik" style={{ fontSize: 16, color: T.textPrimary }}>{children}</div>
    {sag && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{sag}</div>}
  </div>;
}

// "Egemen Özayaz" → "egemen-ozayaz"
const adresYap = (s) => String(s || "").toLocaleLowerCase("tr").replace(/ı/g, "i").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ş/g, "s").replace(/ö/g, "o").replace(/ç/g, "c")
  .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

// Fotoğraflar yüklenmeden önce küçültülür (telefonda hızlı açılsın)
async function kucult(dosya, enBuyuk) {
  if (!dosya.type.startsWith("image/") || dosya.type === "image/svg+xml") return dosya;
  const adres = URL.createObjectURL(dosya);
  try {
    const img = await new Promise((tamam, hata) => { const i = new Image(); i.onload = () => tamam(i); i.onerror = () => hata(new Error("Görsel açılamadı.")); i.src = adres; });
    const oran = Math.min(1, enBuyuk / Math.max(img.width, img.height));
    if (oran === 1 && dosya.size < 600 * 1024) return dosya;
    const tuval = document.createElement("canvas");
    tuval.width = Math.round(img.width * oran); tuval.height = Math.round(img.height * oran);
    tuval.getContext("2d").drawImage(img, 0, 0, tuval.width, tuval.height);
    const png = dosya.type === "image/png"; // logo saydam kalsın
    const blob = await new Promise((tamam) => tuval.toBlob(tamam, png ? "image/png" : "image/jpeg", 0.88));
    return blob ? new File([blob], png ? "gorsel.png" : "gorsel.jpg", { type: blob.type }) : dosya;
  } finally { URL.revokeObjectURL(adres); }
}
export async function gorselYukle(dosya, kartId, enBuyuk = 1400) {
  const hazir = await kucult(dosya, enBuyuk);
  const uzanti = (hazir.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
  const yol = `${kartId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${uzanti}`;
  const { error } = await supabase.storage.from("kartvizit").upload(yol, hazir, { contentType: hazir.type, cacheControl: "31536000" });
  if (error) throw error;
  return supabase.storage.from("kartvizit").getPublicUrl(yol).data.publicUrl;
}

// Fotoğrafı yuvarlak çerçeveye elle yerleştirme: sürükle, büyüt/küçült (kaydırıcı, fare tekerleği ya da iki parmak)
// oran: en/boy (kişi fotoğrafı 1, kapak 16/5); yuvarlak: kişi fotoğrafında çerçeve daire
function FotoYerlestir({ kaynak, onTamam, onIptal, oran = 1, yuvarlak = true, ciktiEn = 800, baslik = "Fotoğrafı yerleştir", sigdir = false }) {
  const CE = oran >= 1 ? 300 : Math.round(300 * oran), CB = Math.round(CE / oran);
  const CIKTI_EN = ciktiEn, CIKTI_BOY = Math.round(ciktiEn / oran);
  const [img, setImg] = useState(null);
  const [hata, setHata] = useState("");
  const [zum, setZum] = useState(1);
  const [konum, setKonum] = useState({ x: 0, y: 0 });
  const [mesgul, setMesgul] = useState(false);
  const [zemin, setZemin] = useState("#fff");
  const parmaklar = useRef(new Map());
  const ilk = useRef(null);
  useEffect(() => {
    const adres = typeof kaynak === "string" ? kaynak : URL.createObjectURL(kaynak);
    const i = new Image(); i.crossOrigin = "anonymous";
    i.onload = () => {
      // sigdir: görselin tamamı çerçeveye sığacak kadar küçültülerek açılır, boşluk görselin kenar rengiyle dolar
      if (sigdir) {
        const kucuk = Math.min(CE / i.naturalWidth, CB / i.naturalHeight) / Math.max(CE / i.naturalWidth, CB / i.naturalHeight);
        setZum(kucuk);
        try {
          const k = document.createElement("canvas"); k.width = 32; k.height = 32; const c = k.getContext("2d"); c.drawImage(i, 0, 0, 32, 32);
          const d = c.getImageData(0, 0, 32, 32).data; let r = 0, g = 0, b = 0, n = 0;
          for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { if (x > 1 && x < 30 && y > 1 && y < 30) continue; const j = (y * 32 + x) * 4; r += d[j]; g += d[j + 1]; b += d[j + 2]; n++; }
          setZemin(`rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`);
        } catch (e) { /* renk okunamazsa beyaz kalır */ }
      }
      setImg(i);
    };
    i.onerror = () => setHata("Fotoğraf açılamadı.");
    i.src = typeof kaynak === "string" ? kaynak + (kaynak.includes("?") ? "&" : "?") + "y=1" : adres;
    return () => { if (typeof kaynak !== "string") URL.revokeObjectURL(adres); };
  }, [kaynak]);
  const taban = img ? Math.max(CE / img.naturalWidth, CB / img.naturalHeight) : 1;
  const enAz = img && sigdir ? Math.min(CE / img.naturalWidth, CB / img.naturalHeight) / taban : 1;
  const olcek = taban * zum;
  // Görsel çerçevenin dışında boşluk bırakmasın
  const sinirla = (p, z = zum) => {
    if (!img) return p;
    const yx = Math.max(0, (img.naturalWidth * taban * z - CE) / 2), yy = Math.max(0, (img.naturalHeight * taban * z - CB) / 2);
    return { x: Math.min(yx, Math.max(-yx, p.x)), y: Math.min(yy, Math.max(-yy, p.y)) };
  };
  const zumAyarla = (z) => { const yeni = Math.min(5, Math.max(enAz, z)); setZum(yeni); setKonum(p => sinirla(p, yeni)); };
  const bas = (e) => { e.currentTarget.setPointerCapture(e.pointerId); parmaklar.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); ilk.current = null; };
  const oynat = (e) => {
    const m = parmaklar.current; if (!m.has(e.pointerId)) return;
    const once = m.get(e.pointerId); m.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (m.size === 1) setKonum(p => sinirla({ x: p.x + e.clientX - once.x, y: p.y + e.clientY - once.y }));
    else if (m.size === 2) {
      const [a, b] = [...m.values()]; const mesafe = Math.hypot(a.x - b.x, a.y - b.y);
      if (!ilk.current) ilk.current = { mesafe, zum };
      else zumAyarla(ilk.current.zum * mesafe / ilk.current.mesafe);
    }
  };
  const birak = (e) => { parmaklar.current.delete(e.pointerId); ilk.current = null; };
  async function tamam() {
    setMesgul(true);
    try {
      const t = document.createElement("canvas"); t.width = CIKTI_EN; t.height = CIKTI_BOY;
      const c = t.getContext("2d"); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
      c.fillStyle = zemin; c.fillRect(0, 0, CIKTI_EN, CIKTI_BOY);
      const k = CIKTI_EN / CE, en = img.naturalWidth * olcek * k, boy = img.naturalHeight * olcek * k;
      c.drawImage(img, CIKTI_EN / 2 + konum.x * k - en / 2, CIKTI_BOY / 2 + konum.y * k - boy / 2, en, boy);
      const blob = await new Promise((ok) => t.toBlob(ok, "image/jpeg", 0.92));
      if (!blob) throw new Error("Fotoğraf hazırlanamadı.");
      await onTamam(new File([blob], "foto.jpg", { type: "image/jpeg" }));
    } catch (e) { setHata(e.message || String(e)); setMesgul(false); }
  }
  return <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={e => { if (e.target === e.currentTarget && !mesgul) onIptal(); }}>
    <div style={{ background: T.bgCard, borderRadius: 18, padding: 20, width: "100%", maxWidth: Math.max(360, CE + 40), boxShadow: T.shadow }}>
      <div className="pm-baslik" style={{ fontSize: 16, color: T.textPrimary, marginBottom: 4 }}>{baslik}</div>
      <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 14, lineHeight: 1.5 }}>Fotoğrafı sürükleyerek kaydırın; büyütmek için alttaki çubuğu ya da iki parmağınızı kullanın.</div>
      <div onPointerDown={bas} onPointerMove={oynat} onPointerUp={birak} onPointerCancel={birak} onWheel={e => zumAyarla(zum * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}
        style={{ width: CE, height: CB, margin: "0 auto", position: "relative", overflow: "hidden", borderRadius: 14, background: img ? zemin : "#111", touchAction: "none", cursor: "grab", userSelect: "none" }}>
        {img && <img src={img.src} alt="" draggable={false} style={{ position: "absolute", left: "50%", top: "50%", width: img.naturalWidth * olcek, height: img.naturalHeight * olcek, maxWidth: "none", transform: `translate(calc(-50% + ${konum.x}px), calc(-50% + ${konum.y}px))`, pointerEvents: "none" }} />}
        <div style={{ position: "absolute", inset: 0, borderRadius: yuvarlak ? "50%" : 0, boxShadow: "0 0 0 999px rgba(0,0,0,.55)", border: "2px solid rgba(255,255,255,.9)", pointerEvents: "none" }} />
        {!img && !hata && <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 13 }}>Açılıyor…</div>}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "14px 4px 4px" }}>
        <span style={{ fontSize: 15, color: T.textMuted }}>−</span>
        <input type="range" min={enAz} max="5" step="0.01" value={zum} onChange={e => zumAyarla(Number(e.target.value))} style={{ flex: 1 }} />
        <span style={{ fontSize: 15, color: T.textMuted }}>+</span>
      </div>
      {hata && <div style={{ fontSize: 12.5, color: T.redText, marginTop: 8 }}>{hata}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        <Dugme onClick={onIptal} disabled={mesgul}>Vazgeç</Dugme>
        <Dugme tur="ana" onClick={tamam} disabled={!img || mesgul}>{mesgul ? "Kaydediliyor…" : "Tamam"}</Dugme>
      </div>
    </div>
  </div>;
}

function indir(adres, ad) { const a = document.createElement("a"); a.href = adres; a.download = ad; document.body.appendChild(a); a.click(); a.remove(); }
// Baskı için QR: PNG (2000 px) ve vektör SVG (matbaa için; ne kadar büyütülse bozulmaz)
async function qrPng(adres) { return QRCode.toDataURL(adres, { errorCorrectionLevel: "M", margin: 3, width: 2000, color: { dark: "#000000", light: "#ffffff" } }); }
async function qrSvg(adres) { return QRCode.toString(adres, { type: "svg", errorCorrectionLevel: "M", margin: 3, color: { dark: "#000000", light: "#ffffff" } }); }

const BOS = { slug: "", client_id: null, ad_soyad: "", unvan: "", firma: "", telefon: "", whatsapp: "", eposta: "", web: "", instagram: "", adres: "", konum: "", hakkinda: "", foto: "", logo: "", kapak: "", renk: "#1F2A44", zemin: "acik", baglantilar: [], isler: [], isler_baslik: "", aktif: true };

export default function KartvizitPage({ clients }) {
  const [liste, setListe] = useState(null);
  const [hata, setHata] = useState("");
  const [acik, setAcik] = useState(null); // düzenlenen kartvizit (yeni ise id yok)

  async function yukle() {
    const { data, error } = await supabase.from("kartvizitler").select("*").order("created_at", { ascending: false });
    if (error) setHata(/kartvizitler|schema cache|does not exist/i.test(error.message) ? "Kartvizit bölümü henüz kurulmamış. Supabase SQL Editor'de panormos-v2/supabase/kartvizit-kurulum.sql dosyasını bir kez çalıştırın." : "Kartvizitler okunamadı: " + error.message);
    else setHata("");
    setListe(data || []);
  }
  useEffect(() => { yukle(); }, []);

  const musteriAdi = (id) => (clients || []).find(c => c.id === id)?.name || "";

  if (acik) return <Duzenle ilk={acik} clients={clients} mevcutAdresler={(liste || []).filter(x => x.id !== acik.id).map(x => x.slug)} onGeri={() => { setAcik(null); yukle(); }} />;
  if (liste === null) return <div style={{ color: T.textMuted, padding: 20 }}>Yükleniyor…</div>;

  return <div>
    <div style={kart}>
      <Baslik sag={<Dugme tur="ana" onClick={() => setAcik({ ...BOS })} disabled={!!hata}>+ Yeni kartvizit</Dugme>}>Dijital kartvizitler</Baslik>
      <div style={{ fontSize: 12.5, color: T.textSecondary, lineHeight: 1.6 }}>Basılı kartvizitteki QR kod, kişinin sabit adresini açar. Fotoğraf, telefon, bağlantılar ve "neler yapıyoruz" bölümü buradan istenildiği zaman değiştirilir; basılmış QR kod aynı kalır.</div>
      {hata && <div style={{ marginTop: 12, fontSize: 13, color: T.redText, background: T.redDim, padding: "10px 12px", borderRadius: 10 }}>{hata}</div>}
    </div>
    {!hata && <OfisQrlari liste={liste} musteriAdi={musteriAdi} />}
    {!hata && liste.length === 0 && <div style={{ ...kart, textAlign: "center", color: T.textMuted, fontSize: 13 }}>Henüz kartvizit yok. "Yeni kartvizit" ile ilkini oluşturun.</div>}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))", gap: 14 }}>
      {liste.map(k => <div key={k.id} style={{ ...kart, marginBottom: 0, padding: 16, cursor: "pointer", opacity: k.aktif ? 1 : .6 }} onClick={() => setAcik(k)}>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          {k.foto ? <img src={k.foto} alt="" style={{ width: 52, height: 52, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} /> : <div style={{ width: 52, height: 52, borderRadius: "50%", background: k.renk || T.bgInput, flexShrink: 0 }} />}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 800, color: T.textPrimary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{k.ad_soyad || "Adsız"}</div>
            <div style={{ fontSize: 12, color: T.textSecondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{[k.unvan, k.firma || musteriAdi(k.client_id)].filter(Boolean).join(" · ") || "—"}</div>
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, fontSize: 11.5, color: T.textMuted }}>
          <span>/k/{k.slug}</span>
          <span>{k.aktif ? `${k.okutma || 0} okutma` : "Yayında değil"}</span>
        </div>
      </div>)}
    </div>
  </div>;
}

// Ofis QR'ı: aynı müşteriye bağlı tüm kartvizitler tek sayfada (cepli dosya, broşür, tabela gibi ortak basılı işler için)
function OfisQrlari({ liste, musteriAdi }) {
  const gruplar = Object.values(liste.filter(k => k.aktif && k.client_id).reduce((acc, k) => { (acc[k.client_id] = acc[k.client_id] || { id: k.client_id, kisiler: [] }).kisiler.push(k); return acc; }, {}));
  const [qrlar, setQrlar] = useState({});
  useEffect(() => { gruplar.forEach(g => { const adres = `https://panormosmedya.com/ekip/${g.id.slice(0, 8)}`; if (!qrlar[adres]) qrPng(adres).then(q => setQrlar(m => ({ ...m, [adres]: q }))).catch(() => {}); }); }, [liste]);
  if (!gruplar.length) return null;
  return <div style={kart}>
    <Baslik>Ofis QR kodu (cepli dosya ve ortak baskılar)</Baslik>
    <div style={{ fontSize: 12.5, color: T.textSecondary, lineHeight: 1.6, marginBottom: 12 }}>Bu QR okutulunca ofisin bütün danışmanları fotoğraflarıyla listelenir; birine dokununca o kişinin kartviziti (telefon, WhatsApp, rehbere kaydet ve diğer her şey) açılır. Yeni danışman eklenince veya biri yayından kaldırılınca sayfa kendiliğinden güncellenir, basılı QR değişmez.</div>
    {gruplar.map(g => {
      const adres = `https://panormosmedya.com/ekip/${g.id.slice(0, 8)}`;
      const ad = musteriAdi(g.id) || g.kisiler[0].firma || "Ofis";
      const dosya = `qr-ofis-${ad.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}`;
      return <div key={g.id} style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", padding: "12px 0", borderTop: `1px solid ${T.border}` }}>
        {qrlar[adres] && <img src={qrlar[adres]} alt="QR kod" style={{ width: 120, height: 120, borderRadius: 10, background: "#fff", border: `1px solid ${T.border}` }} />}
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: 14.5, fontWeight: 800, color: T.textPrimary }}>{ad}</div>
          <div style={{ fontSize: 12, color: T.textSecondary, marginTop: 3 }}>{g.kisiler.length} danışman: {g.kisiler.map(k => k.ad_soyad).join(", ")}</div>
          <a href={adres} target="_blank" rel="noreferrer" style={{ fontSize: 12.5, color: T.indigoText, display: "inline-block", marginTop: 6 }}>{adres.replace("https://", "")}</a>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <Dugme tur="ana" onClick={async () => { const s = await qrSvg(adres); indir(URL.createObjectURL(new Blob([s], { type: "image/svg+xml" })), `${dosya}.svg`); }}>QR indir (baskı, SVG)</Dugme>
            <Dugme onClick={async () => indir(await qrPng(adres), `${dosya}.png`)}>QR indir (PNG)</Dugme>
            <Dugme onClick={() => { try { navigator.clipboard.writeText(adres); } catch (e) { /* kopyalanamadı */ } }}>Adresi kopyala</Dugme>
          </div>
        </div>
      </div>;
    })}
  </div>;
}

function Duzenle({ ilk, clients, mevcutAdresler, onGeri }) {
  const [k, setK] = useState({ ...BOS, ...ilk, baglantilar: Array.isArray(ilk.baglantilar) ? ilk.baglantilar : [], isler: Array.isArray(ilk.isler) ? ilk.isler : [] });
  const [kayitli, setKayitli] = useState(!!ilk.id); // adres kilitli mi
  const [adresElle, setAdresElle] = useState(false);
  const [mesgul, setMesgul] = useState("");
  const [bilgi, setBilgi] = useState("");
  const [hata, setHata] = useState("");
  const [qr, setQr] = useState("");
  // WhatsApp'ta gönderilecek mesaj: panelde düzenlenir, bu bilgisayarda kartvizit başına hatırlanır. Bağlantı her zaman en sonda eklenir.
  const hazirMesaj = () => {
    const ad = String(k.ad_soyad || "").trim(), alt = [k.unvan, k.firma].map(x => String(x || "").trim()).filter(Boolean).join(" · ");
    return [[`Merhaba, ben ${ad ? `*${ad}*` : ""}`.trim(), alt].filter(Boolean).join("\n"), "Dijital kartvizitimi gönderiyorum. Tek dokunuşla arayabilir, WhatsApp'tan yazabilir ve beni rehberinize kaydedebilirsiniz."].join("\n\n");
  };
  const mesajAnahtar = `kv-mesaj-${ilk.id || "yeni"}`;
  const [mesaj, setMesaj] = useState(() => { try { return localStorage.getItem(mesajAnahtar) || ""; } catch { return ""; } });
  const mesajDegis = (v) => { setMesaj(v); try { v ? localStorage.setItem(mesajAnahtar, v) : localStorage.removeItem(mesajAnahtar); } catch { /* gizli sekme */ } };
  const degis = (alan, deger) => setK(x => ({ ...x, [alan]: deger }));
  const adres = `${SITE}/k/${k.slug}`;
  const musteriler = [...(clients || [])].filter(c => !c.deletedAt && !c.deleted_at).sort((a, b) => a.name.localeCompare(b.name, "tr"));

  useEffect(() => { if (kayitli && k.slug) qrPng(adres).then(setQr).catch(() => setQr("")); }, [kayitli, k.slug]);

  async function kaydet() {
    setHata(""); setBilgi("");
    if (!k.ad_soyad.trim()) return setHata("Ad soyad yazın.");
    if (!/^[a-z0-9-]{2,60}$/.test(k.slug)) return setHata("Adres en az 2 karakter olmalı; yalnızca küçük harf, rakam ve tire içerebilir.");
    if (!kayitli && mevcutAdresler.includes(k.slug)) return setHata("Bu adres başka bir kartvizitte kullanılıyor; farklı bir adres yazın.");
    setMesgul("kaydet");
    const { id, created_at, okutma, ...alanlar } = k;
    const satir = { ...alanlar, client_id: k.client_id || null, baglantilar: k.baglantilar.filter(b => b.adres || b.baslik), isler: k.isler.filter(i => i.gorsel || i.baslik), updated_at: new Date().toISOString() };
    const { data, error } = id
      ? await supabase.from("kartvizitler").update(satir).eq("id", id).select().single()
      : await supabase.from("kartvizitler").insert(satir).select().single();
    setMesgul("");
    if (error) return setHata(/duplicate|unique/i.test(error.message) ? "Bu adres başka bir kartvizitte kullanılıyor; farklı bir adres yazın." : "Kaydedilemedi: " + error.message);
    setK(x => ({ ...x, id: data.id, okutma: data.okutma }));
    setKayitli(true);
    setBilgi(id ? "Kaydedildi. Kartvizit sayfası güncellendi." : "Kartvizit oluşturuldu. QR kodu aşağıdan indirebilirsiniz.");
  }

  // Görsel yüklemek için kartvizit önce kaydedilmiş olmalı (dosyalar kartvizitin klasörüne konur)
  // Kişinin fotoğrafı seçilince önce yerleştirme ekranı açılır; "Tamam" deyince kırpılmış hali yüklenir
  const [yerlestir, setYerlestir] = useState(null);
  async function yerlesmisYukle(dosya) {
    const alan = yerlestir.alan;
    const url = await gorselYukle(dosya, k.id || "yeni", alan === "kapak" ? 1600 : 800);
    degis(alan, url); setYerlestir(null);
  }
  async function gorselSec(e, alan, enBuyuk, sira) {
    const dosya = e.target.files?.[0]; e.target.value = "";
    if (!dosya) return;
    if ((alan === "foto" || alan === "kapak") && dosya.type.startsWith("image/") && dosya.type !== "image/svg+xml") { setYerlestir({ alan, kaynak: dosya }); return; }
    setHata(""); setMesgul(alan + (sira ?? ""));
    try {
      const url = await gorselYukle(dosya, k.id || "yeni", enBuyuk);
      if (sira === undefined) degis(alan, url);
      else setK(x => ({ ...x, isler: x.isler.map((is, i) => i === sira ? { ...is, gorsel: url } : is) }));
    } catch (err) { setHata("Görsel yüklenemedi: " + (err.message || err)); }
    setMesgul("");
  }
  const gorselAlani = (alan, etiket, enBuyuk, ipucu) => <Alan etiket={etiket} ipucu={ipucu}>
    <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
      {k[alan] ? <img src={k[alan]} alt="" style={{ width: 54, height: 54, borderRadius: alan === "foto" ? "50%" : 10, objectFit: alan === "logo" ? "contain" : "cover", background: "#fff", border: `1px solid ${T.border}`, flexShrink: 0 }} /> : <div style={{ width: 54, height: 54, borderRadius: alan === "foto" ? "50%" : 10, background: T.bgInput, border: `1px dashed ${T.border}`, flexShrink: 0 }} />}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <label style={{ fontSize: 12.5, fontWeight: 700, padding: "7px 13px", borderRadius: 10, cursor: "pointer", color: T.textSecondary, border: `1px solid ${T.border}` }}>
          {mesgul === alan ? "Yükleniyor…" : (k[alan] ? "Değiştir" : "Yükle")}
          <input type="file" accept="image/*" onChange={e => gorselSec(e, alan, enBuyuk)} style={{ display: "none" }} />
        </label>
        {(alan === "foto" || alan === "kapak") && k[alan] && <Dugme onClick={() => setYerlestir({ alan, kaynak: k[alan] })}>Çerçeveye yerleştir</Dugme>}
        {k[alan] && <Dugme onClick={() => degis(alan, "")}>Kaldır</Dugme>}
      </div>
    </div>
  </Alan>;

  const baglantiDegis = (i, alan, deger) => setK(x => ({ ...x, baglantilar: x.baglantilar.map((b, j) => j === i ? { ...b, [alan]: deger } : b) }));
  const isDegis = (i, alan, deger) => setK(x => ({ ...x, isler: x.isler.map((b, j) => j === i ? { ...b, [alan]: deger } : b) }));
  const tasi = (alan, i, yon) => setK(x => { const l = [...x[alan]]; const j = i + yon; if (j < 0 || j >= l.length) return x; [l[i], l[j]] = [l[j], l[i]]; return { ...x, [alan]: l }; });
  const cikar = (alan, i) => setK(x => ({ ...x, [alan]: x[alan].filter((_, j) => j !== i) }));
  const kucukDugme = { border: `1px solid ${T.border}`, background: "transparent", color: T.textSecondary, borderRadius: 8, width: 30, height: 34, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 };

  return <div>
    {yerlestir && <FotoYerlestir kaynak={yerlestir.kaynak} {...(yerlestir.alan === "kapak" ? { oran: 16 / 5, yuvarlak: false, ciktiEn: 1600, baslik: "Kapak görselini yerleştir", sigdir: true } : {})} onIptal={() => setYerlestir(null)} onTamam={async (f) => { try { await yerlesmisYukle(f); } catch (err) { throw new Error("Fotoğraf yüklenemedi: " + (err.message || err)); } }} />}
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
      <Dugme onClick={onGeri}>‹ Kartvizitler</Dugme>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {kayitli && <Dugme onClick={() => window.open(adres, "_blank")}>Sayfayı aç</Dugme>}
        <Dugme tur="ana" onClick={kaydet} disabled={!!mesgul}>{mesgul === "kaydet" ? "Kaydediliyor…" : "Kaydet"}</Dugme>
      </div>
    </div>
    {hata && <div style={{ marginBottom: 14, fontSize: 13, color: T.redText, background: T.redDim, padding: "10px 12px", borderRadius: 10 }}>{hata}</div>}
    {bilgi && <div style={{ marginBottom: 14, fontSize: 13, color: T.greenText, background: T.greenDim, padding: "10px 12px", borderRadius: 10 }}>{bilgi}</div>}

    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 340px", gap: 18, alignItems: "start" }} className="kvp-iki">
      <style>{`@media (max-width: 980px) { .kvp-iki { grid-template-columns: 1fr !important; } .kvp-onizleme { position: static !important; } }`}</style>
      <div>
        <div style={kart}>
          <Baslik>Kişi</Baslik>
          <div style={izgara}>
            <Alan etiket="Ad soyad"><input style={girdi} value={k.ad_soyad} onChange={e => { const v = e.target.value; setK(x => ({ ...x, ad_soyad: v, slug: kayitli || adresElle ? x.slug : adresYap(v) })); }} placeholder="Ör. Ahmet Ayaz" /></Alan>
            <Alan etiket="Unvan"><input style={girdi} value={k.unvan} onChange={e => degis("unvan", e.target.value)} placeholder="Ör. Gayrimenkul Danışmanı" /></Alan>
            <Alan etiket="Firma"><input style={girdi} value={k.firma} onChange={e => degis("firma", e.target.value)} placeholder="Ör. Ayaz Gayrimenkul" /></Alan>
            <Alan etiket="Müşteri (panelde)"><select style={girdi} value={k.client_id || ""} onChange={e => degis("client_id", e.target.value || null)}><option value="">Seçilmedi</option>{musteriler.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Alan>
            <Alan etiket="Telefon"><input style={girdi} value={k.telefon} onChange={e => degis("telefon", e.target.value)} placeholder="0532 000 00 00" inputMode="tel" /></Alan>
            <Alan etiket="WhatsApp (farklıysa)"><input style={girdi} value={k.whatsapp} onChange={e => degis("whatsapp", e.target.value)} placeholder="Boşsa telefon kullanılır" inputMode="tel" /></Alan>
            <Alan etiket="Web sitesi"><input style={girdi} value={k.web} onChange={e => degis("web", e.target.value)} placeholder="firma.com" /></Alan>
            <Alan etiket="Instagram"><input style={girdi} value={k.instagram} onChange={e => degis("instagram", e.target.value)} placeholder="kullanıcı adı ya da bağlantı" /></Alan>
            <Alan etiket="Konum bağlantısı"><input style={girdi} value={k.konum} onChange={e => degis("konum", e.target.value)} placeholder="Google Haritalar bağlantısı" /></Alan>
            <Alan etiket="Adres" genis><input style={girdi} value={k.adres} onChange={e => degis("adres", e.target.value)} placeholder="Ofis adresi" /></Alan>
            <Alan etiket="Hakkında" genis><textarea style={{ ...girdi, minHeight: 84, resize: "vertical" }} value={k.hakkinda} onChange={e => degis("hakkinda", e.target.value)} placeholder="Kısa tanıtım: ne iş yapıyor, hangi bölgede çalışıyor" /></Alan>
          </div>
        </div>

        <div style={kart}>
          <Baslik>Görünüm</Baslik>
          <div style={izgara}>
            {gorselAlani("foto", "Kişinin fotoğrafı", 800, "Kare ya da yüzün ortada olduğu bir fotoğraf")}
            {gorselAlani("logo", "Firma logosu", 600, "Sağ üstte görünür; saydam PNG en iyisi")}
            {gorselAlani("kapak", "Kapak görseli", 1600, "1600×500 px. Yüklenen görsel bu ölçüye kendiliğinden sığdırılır; boşsa ana renk kullanılır")}
            <Alan etiket="Ana renk">
              <div style={{ display: "flex", gap: 8 }}>
                <input type="color" value={/^#[0-9a-f]{6}$/i.test(k.renk) ? k.renk : "#1F2A44"} onChange={e => degis("renk", e.target.value)} style={{ width: 44, height: 38, padding: 0, border: `1px solid ${T.border}`, borderRadius: 10, background: "transparent", cursor: "pointer" }} />
                <input style={girdi} value={k.renk} onChange={e => degis("renk", e.target.value)} placeholder="#1F2A44" />
              </div>
            </Alan>
            <Alan etiket="Zemin"><select style={girdi} value={k.zemin} onChange={e => degis("zemin", e.target.value)}><option value="acik">Açık</option><option value="koyu">Koyu</option></select></Alan>
          </div>
          {!k.id && <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 10 }}>İpucu: önce "Kaydet"e basıp sonra görselleri yüklerseniz dosyalar kartvizitin kendi klasöründe toplanır.</div>}
        </div>

        <div style={kart}>
          <Baslik sag={<Dugme onClick={() => setK(x => ({ ...x, baglantilar: [...x.baglantilar, { baslik: "", adres: "" }] }))}>+ Bağlantı ekle</Dugme>}>Ek bağlantılar</Baslik>
          <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 10 }}>Web sitesi ve Instagram yukarıda. Buraya Facebook, TikTok, YouTube, sahibinden mağazası, katalog gibi başka bağlantılar eklenir; simge adresten kendiliğinden seçilir.</div>
          {k.baglantilar.length === 0 && <div style={{ fontSize: 12.5, color: T.textMuted }}>Ek bağlantı yok.</div>}
          {k.baglantilar.map((b, i) => <div key={i} style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
            <input style={{ ...girdi, flex: "1 1 150px", width: "auto" }} value={b.baslik || ""} onChange={e => baglantiDegis(i, "baslik", e.target.value)} placeholder="Başlık (ör. İlanlarımız)" />
            <input style={{ ...girdi, flex: "2 1 220px", width: "auto" }} value={b.adres || ""} onChange={e => baglantiDegis(i, "adres", e.target.value)} placeholder="Bağlantı adresi" />
            <button type="button" style={kucukDugme} onClick={() => tasi("baglantilar", i, -1)} title="Yukarı">↑</button>
            <button type="button" style={kucukDugme} onClick={() => tasi("baglantilar", i, 1)} title="Aşağı">↓</button>
            <button type="button" style={kucukDugme} onClick={() => cikar("baglantilar", i)} title="Kaldır">✕</button>
          </div>)}
        </div>

        <div style={kart}>
          <Baslik sag={<Dugme onClick={() => setK(x => ({ ...x, isler: [...x.isler, { baslik: "", gorsel: "", adres: "" }] }))}>+ Kutu ekle</Dugme>}>Neler yapıyoruz</Baslik>
          <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 10 }}>Kartviziti okutan kişinin göreceği görselli kutular: hizmetler, öne çıkan ilanlar, tamamlanan işler. Bağlantı yazılırsa kutuya dokununca o sayfa açılır.</div>
          <Alan etiket="Bölüm başlığı"><input style={{ ...girdi, marginBottom: 12 }} value={k.isler_baslik || ""} onChange={e => degis("isler_baslik", e.target.value)} placeholder="Neler yapıyoruz" /></Alan>
          {k.isler.map((is, i) => <div key={i} style={{ display: "flex", gap: 8, marginBottom: 10, alignItems: "center", flexWrap: "wrap" }}>
            <label style={{ width: 64, height: 48, borderRadius: 9, border: `1px dashed ${T.border}`, background: T.bgInput, cursor: "pointer", flexShrink: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10.5, color: T.textMuted }}>
              {is.gorsel ? <img src={is.gorsel} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (mesgul === "isler" + i ? "…" : "Görsel")}
              <input type="file" accept="image/*" onChange={e => gorselSec(e, "isler", 1200, i)} style={{ display: "none" }} />
            </label>
            <input style={{ ...girdi, flex: "1 1 150px", width: "auto" }} value={is.baslik || ""} onChange={e => isDegis(i, "baslik", e.target.value)} placeholder="Başlık (ör. Satılık villalar)" />
            <input style={{ ...girdi, flex: "1 1 170px", width: "auto" }} value={is.adres || ""} onChange={e => isDegis(i, "adres", e.target.value)} placeholder="Bağlantı (isteğe bağlı)" />
            <button type="button" style={kucukDugme} onClick={() => tasi("isler", i, -1)} title="Yukarı">↑</button>
            <button type="button" style={kucukDugme} onClick={() => tasi("isler", i, 1)} title="Aşağı">↓</button>
            <button type="button" style={kucukDugme} onClick={() => cikar("isler", i)} title="Kaldır">✕</button>
          </div>)}
        </div>

        <div style={kart}>
          <Baslik>Adres ve QR kod</Baslik>
          <Alan etiket="Kartvizit adresi" ipucu={kayitli ? "Adres kilitli: basılmış QR kodlar bozulmasın diye kaydedildikten sonra değiştirilemez." : "Kaydettikten sonra değiştirilemez. Kısa ve sade tutun; kişi adı uygundur."}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 13, color: T.textMuted, whiteSpace: "nowrap" }}>panormosmedya.com/k/</span>
              <input style={{ ...girdi, opacity: kayitli ? .7 : 1 }} value={k.slug} disabled={kayitli} onChange={e => { setAdresElle(true); degis("slug", adresYap(e.target.value)); }} placeholder="ad-soyad" />
            </div>
          </Alan>
          <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 14, fontSize: 13, color: T.textPrimary, cursor: "pointer" }}>
            <input type="checkbox" checked={!!k.aktif} onChange={e => degis("aktif", e.target.checked)} /> Yayında (işaret kaldırılırsa QR okutulunca "kartvizit bulunamadı" görünür; tekrar işaretleyince aynı QR yine çalışır. Basılı QR bozulmasın diye kartvizit silinemez ve adresi değiştirilemez.)
          </label>
          {kayitli ? <div style={{ display: "flex", gap: 16, alignItems: "center", marginTop: 16, flexWrap: "wrap" }}>
            {qr && <img src={qr} alt="QR kod" style={{ width: 150, height: 150, borderRadius: 10, background: "#fff", border: `1px solid ${T.border}` }} />}
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontSize: 12.5, color: T.textSecondary, marginBottom: 10, wordBreak: "break-all" }}>{adres}</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Dugme tur="ana" onClick={async () => { const s = await qrSvg(adres); indir(URL.createObjectURL(new Blob([s], { type: "image/svg+xml" })), `qr-${k.slug}.svg`); }}>QR indir (baskı, SVG)</Dugme>
                <Dugme onClick={async () => indir(await qrPng(adres), `qr-${k.slug}.png`)}>QR indir (PNG)</Dugme>
                <Dugme onClick={() => { navigator.clipboard?.writeText(adres); setBilgi("Adres kopyalandı."); }}>Adresi kopyala</Dugme>
              </div>
              <div style={{ marginTop: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 6 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: T.textPrimary }}>WhatsApp mesajı</span>
                  {mesaj && <button type="button" onClick={() => mesajDegis("")} style={{ background: "none", border: 0, padding: 0, fontSize: 12, color: T.textMuted, cursor: "pointer", textDecoration: "underline" }}>Hazır mesaja dön</button>}
                </div>
                <textarea style={{ ...girdi, minHeight: 96, resize: "vertical", lineHeight: 1.5, fontFamily: "inherit" }} value={mesaj || hazirMesaj()} onChange={e => mesajDegis(e.target.value)} />
                <div style={{ fontSize: 11.5, color: T.textMuted, margin: "6px 0 10px" }}>Kartvizit bağlantısı mesajın sonuna kendiliğinden eklenir; WhatsApp onu fotoğraflı kart olarak gösterir.</div>
                <Dugme tur="ana" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`${(mesaj || hazirMesaj()).trim()}\n\n${adres}`)}`, "_blank")}>WhatsApp'ta gönder</Dugme>
              </div>
              <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 10, lineHeight: 1.55 }}>Baskı için: QR en az 2 × 2 cm, siyah, beyaz zemin üzerinde ve çevresindeki beyaz boşlukla birlikte kullanılmalı. Matbaaya SVG dosyasını verin; basmadan önce telefonla okutup deneyin.{k.okutma ? ` Bu kartvizit şimdiye kadar ${k.okutma} kez okutuldu.` : ""}</div>
            </div>
          </div> : <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 14 }}>QR kod, kartvizit kaydedildikten sonra burada görünür.</div>}
        </div>
      </div>

      <div className="kvp-onizleme" style={{ position: "sticky", top: 84 }}>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: T.textSecondary, marginBottom: 8 }}>Önizleme</div>
        <div style={{ borderRadius: 26, overflowX: "hidden", border: `6px solid ${THEME === "light" ? "#0E0E14" : "#2A2A37"}`, maxHeight: "74vh", overflowY: "auto" }}>
          <div style={{ pointerEvents: "none" }}><KartvizitGorunum k={k} onizleme /></div>
        </div>
      </div>
    </div>
  </div>;
}
