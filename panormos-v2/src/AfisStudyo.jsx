import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { T } from "./theme";
import { Btn, Select, Input, Textarea, FormField, Modal, ModalActions, swalAlert, swalConfirm } from "./App.jsx";
import { depoyaYukleIlerlemeli } from "./Planlayici.jsx";

// Panel → Tasarım Stüdyosu: afiş, video ve tasarım istekleri. Referans + bizim dosyalar + bilgiler → istenen iş.
// Dosyalar "afis" deposunda olduğu gibi saklanır (kırpılmaz, küçültülmez). Tablo: supabase/ekip-kurulum-2.sql, studyo-turleri.sql
// gorseller içindeki her dosyanın "grup" alanı vardır: cekim, logo, muzik.

const TURLER = {
  afis: { ad: "Afiş", simge: "🎧", acik: "DJ gecesi, konser, etkinlik. Arkasında video akan, hareketli ya da sabit.", olcu: "1080x1920", ornek: "Örn. Cumartesi DJ gecesi", yazi: "Afişte başka ne yazsın?", yaziOrnek: "Giriş bilgisi, sponsor, slogan…" },
  video: { ad: "Video", simge: "🎬", acik: "Reels, tanıtım, mekân ya da ürün videosu kurgusu.", olcu: "1080x1920", ornek: "Örn. Yılbaşı pastası reels", yazi: "Videoda ne anlatılsın, ne yazsın?", yaziOrnek: "Konu, ekrandaki yazılar, varsa konuşma metni" },
  tasarim: { ad: "Tasarım", simge: "🎨", acik: "Paylaşım görseli, kaydırmalı, hikâye, kampanya duyurusu.", olcu: "1080x1350", ornek: "Örn. 25 Aralık yılbaşı paylaşımı", yazi: "Üstünde ne yazsın?", yaziOrnek: "Başlık, açıklama, fiyat, telefon…" },
};
const BICIM = [["videolu", "Videolu: arkada çekim akar"], ["hareketli", "Hareketli: yazı ve görsel oynar"], ["sabit", "Sabit: tek görsel"]];
const isTuru = (a) => TURLER[a.is_turu] ? a.is_turu : "afis";
const grubu = (a, g) => (a.gorseller || []).filter(d => (d.grup || "cekim") === g);
const gunYaz = (g) => new Date(g + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" });
// İşe başlamak için eksik kalanlar; kayda engel değildir, kartın üstünde yazar.
function eksikler(a) {
  const t = isTuru(a), d = a.detay || {}, e = [];
  if (!a.ornekler?.length && !a.ornek_linkler?.length) e.push("referans");
  if (t === "afis") { if (!d.sahne) e.push("sahne alan kişi"); if (!d.gun) e.push("etkinlik günü"); if (!d.saat) e.push("saat"); if (!d.telefon) e.push("rezervasyon telefonu"); }
  else if (!a.yazilar) e.push(t === "video" ? "videonun konusu" : "yazılar");
  if (!grubu(a, "cekim").length && !d.klasor) e.push(t === "tasarim" ? "fotoğraf" : "çekimler");
  if (!grubu(a, "logo").length) e.push("logo");
  if ((t === "video" || (t === "afis" && d.bicim !== "sabit")) && !grubu(a, "muzik").length && !d.muzik) e.push("müzik");
  return e;
}

const DURUM = { bekliyor: ["Sırada", "amberText"], hazirlaniyor: ["Hazırlanıyor", "indigoText"], onayda: ["Onayınızı bekliyor", "redText"], revize: ["Düzeltilecek", "amberText"], onaylandi: ["Onaylandı", "greenText"], iptal: ["İptal", "textMuted"] };
const OLCU = [["1080x1920", "Hikâye / Reels (dikey 9:16)"], ["1080x1350", "Post (4:5)"], ["1080x1440", "Post (3:4)"], ["1080x1080", "Kare"], ["1920x1080", "Ekran (yatay 16:9)"]];
const turu = (f) => f.type.startsWith("video/") ? "video" : f.type.startsWith("image/") ? "resim" : f.type.startsWith("audio/") ? "ses" : "dosya";

async function imzala(yollar) {
  if (!yollar.length) return {};
  const { data } = await supabase.storage.from("afis").createSignedUrls(yollar, 3600);
  return Object.fromEntries((data || []).filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]));
}

function Dosyalar({ liste, urller, sil }) {
  if (!liste?.length) return null;
  return <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 8 }}>{liste.map(d => { const u = urller[d.yol]; return <div key={d.yol} style={{ width: 120 }}>
    <a href={u} target="_blank" rel="noopener noreferrer" title={d.ad} style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 150, background: T.bgInput, border: `1px solid ${T.border}`, borderRadius: 10, overflow: "hidden", color: T.textSecondary, fontSize: 12, textAlign: "center" }}>
      {u && d.tur === "resim" ? <img src={u} alt={d.ad} loading="lazy" style={{ maxWidth: "100%", maxHeight: "100%" }} /> : u && d.tur === "video" ? <video src={u} muted playsInline preload="metadata" aria-label={d.ad} style={{ maxWidth: "100%", maxHeight: "100%" }} /> : d.tur === "ses" ? "🎵 Müziği aç" : "Dosyayı aç"}
    </a>
    <div style={{ fontSize: 11.5, color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 3 }}>{d.ad}</div>
    {sil && <button type="button" onClick={() => sil(d)} style={{ background: "none", border: "none", padding: "4px 0", fontSize: 12, color: T.redText, cursor: "pointer" }}>Çıkar</button>}
  </div>; })}</div>;
}

function YukleAlani({ etiket, yardim, liste, setListe, klasor, kabul, grup, mesgul, setMesgul }) {
  const [yuzde, setYuzde] = useState("");
  const [urller, setUrller] = useState({});
  useEffect(() => { let iptal = false; imzala(liste.map(d => d.yol)).then(u => { if (!iptal) setUrller(u); }); return () => { iptal = true; }; }, [liste]);
  const yukle = async (files) => {
    setMesgul(true);
    for (const [i, f] of files.entries()) {
      const uzanti = (f.name.match(/\.[a-z0-9]{1,5}$/i) || [""])[0].toLowerCase(), yol = `${klasor}/${crypto.randomUUID()}${uzanti}`;
      try { await depoyaYukleIlerlemeli("afis", yol, f, o => setYuzde(`${i + 1}/${files.length} yükleniyor, %${Math.round(o * 100)}`)); setListe(l => [...l, { yol, ad: f.name, tur: turu(f), ...(grup ? { grup } : {}) }]); }
      catch (e) { swalAlert(`${f.name} yüklenemedi: ${e.message}`); }
    }
    setYuzde(""); setMesgul(false);
  };
  return <FormField label={etiket}>
    <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 7 }}>{yardim}</div>
    <input type="file" multiple accept={kabul || "image/*,video/*,.psd,.ai,.aep,.zip,.pdf"} aria-label={etiket} disabled={mesgul} onChange={e => { const f = [...e.target.files]; e.target.value = ""; if (f.length) yukle(f); }} style={{ fontSize: 13, color: T.textSecondary, maxWidth: "100%" }} />
    {yuzde && <div role="status" style={{ fontSize: 12.5, color: T.amberText, marginTop: 6 }}>{yuzde}</div>}
    <Dosyalar liste={liste} urller={urller} sil={d => setListe(l => l.filter(x => x.yol !== d.yol))} />
  </FormField>;
}

function Form({ ilk, clients, currentStaff, kapat, yenile }) {
  const tip = isTuru(ilk), T0 = TURLER[tip], ilkDetay = ilk.detay || {};
  const [f, setF] = useState({ client_id: ilk.client_id || "", baslik: ilk.baslik || "", olcu: ilk.olcu || T0.olcu, yazilar: ilk.yazilar || "", aciklama: ilk.aciklama || "", linkler: (ilk.ornek_linkler || []).join("\n"), teslim: ilk.teslim || "" });
  const [dt, setDt] = useState({ bicim: "videolu", sahne: "", gun: "", saat: "", telefon: "", mekan: "", sure: "15-30 saniye", adet: "1", muzik: "", klasor: "", ...ilkDetay });
  const [ornekler, setOrnekler] = useState(ilk.ornekler || []);
  const [cekim, setCekim] = useState(() => grubu(ilk, "cekim"));
  const [logo, setLogo] = useState(() => grubu(ilk, "logo"));
  const [muzik, setMuzik] = useState(() => grubu(ilk, "muzik"));
  const [klasor] = useState(() => ilk.id || crypto.randomUUID());
  const [mesgul, setMesgul] = useState(false);
  const d = (k) => (e) => setF(x => ({ ...x, [k]: e.target.value }));
  const dd = (k) => (e) => setDt(x => ({ ...x, [k]: e.target.value }));
  const sesli = tip === "video" || (tip === "afis" && dt.bicim !== "sabit");
  const kaydet = async () => {
    if (mesgul) return swalAlert("Yükleme ya da kayıt sürüyor, bitmesini bekleyin.");
    if (!f.baslik.trim()) return swalAlert("İşin adını yazın");
    const linkler = f.linkler.split(/\s+/).filter(Boolean), bozuk = linkler.find(l => !/^https?:\/\/\S+\.\S+/.test(l));
    if (bozuk) return swalAlert("Bu bağlantı geçerli görünmüyor: " + bozuk);
    setMesgul(true);
    const alanlar = tip === "afis" ? ["bicim", "sahne", "gun", "saat", "telefon", "mekan", "muzik", "klasor"] : tip === "video" ? ["sure", "muzik", "klasor"] : ["adet", "klasor"];
    const detay = Object.fromEntries(alanlar.map(k => [k, String(dt[k] || "").trim()]).filter(([, v]) => v));
    const tur = tip === "tasarim" || (tip === "afis" && dt.bicim === "sabit") ? "sabit" : "hareketli";
    const satir = { client_id: f.client_id || null, is_turu: tip, baslik: f.baslik.trim(), tur, olcu: f.olcu, yazilar: f.yazilar.trim(), aciklama: f.aciklama.trim(), detay, ornek_linkler: linkler, ornekler, gorseller: [...cekim, ...logo, ...muzik], teslim: f.teslim || null, updated_at: new Date().toISOString() };
    const { error } = ilk.id ? await supabase.from("afis_istekleri").update(satir).eq("id", ilk.id) : await supabase.from("afis_istekleri").insert({ id: klasor, ...satir, olusturan_ad: currentStaff?.name || "" });
    setMesgul(false);
    if (error) return swalAlert("Kaydedilemedi: " + error.message);
    await yenile(); kapat();
  };
  const yan = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: "0 12px" };
  const ortak = { klasor: `${klasor}/gorsel`, mesgul, setMesgul };
  return <Modal title={ilk.id ? `${T0.ad} isteğini düzenle` : `Yeni ${T0.ad.toLocaleLowerCase("tr-TR")} isteği`} onClose={() => mesgul ? swalAlert("Yükleme sürüyor, bitmesini bekleyin.") : kapat()} width={640}>
    <div style={{ fontSize: 13, color: T.textMuted, marginBottom: 14 }}>Elinizde olanı ekleyip kaydedin. Eksik kalanlar kartın üstünde yazar, sonra tamamlayabilirsiniz.</div>
    <FormField label="Müşteri"><Select value={f.client_id} onChange={d("client_id")}><option value="">Müşteri seçilmedi</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></FormField>
    <FormField label="İşin adı"><Input value={f.baslik} onChange={d("baslik")} placeholder={T0.ornek} /></FormField>
    <div style={yan}>
      {tip === "afis" && <FormField label="Afiş nasıl olsun?"><Select value={dt.bicim} onChange={dd("bicim")}>{BICIM.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></FormField>}
      {tip === "video" && <FormField label="Süre"><Select value={dt.sure} onChange={dd("sure")}>{["15 saniyeden kısa", "15-30 saniye", "30-60 saniye", "1 dakikadan uzun"].map(x => <option key={x}>{x}</option>)}</Select></FormField>}
      {tip === "tasarim" && <FormField label="Kaç görsel?"><Select value={dt.adet} onChange={dd("adet")}>{["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"].map(x => <option key={x}>{x}</option>)}</Select></FormField>}
      <FormField label="Ölçü"><Select value={f.olcu} onChange={d("olcu")}>{OLCU.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></FormField>
      <FormField label="Teslim günü"><Input type="date" value={f.teslim} onChange={d("teslim")} /></FormField>
    </div>
    {tip === "afis" && <div style={yan}>
      <FormField label="DJ ya da sanatçı adı"><Input value={dt.sahne} onChange={dd("sahne")} /></FormField>
      <FormField label="Etkinlik günü"><Input type="date" value={dt.gun} onChange={dd("gun")} /></FormField>
      <FormField label="Saat"><Input type="time" value={dt.saat} onChange={dd("saat")} /></FormField>
      <FormField label="Rezervasyon telefonu"><Input type="tel" value={dt.telefon} onChange={dd("telefon")} /></FormField>
      <FormField label="Mekân ve adres"><Input value={dt.mekan} onChange={dd("mekan")} /></FormField>
    </div>}
    <FormField label={T0.yazi}><Textarea value={f.yazilar} onChange={d("yazilar")} minHeight={70} placeholder={T0.yaziOrnek} /></FormField>
    <FormField label="Referans bağlantısı"><Textarea value={f.linkler} onChange={d("linkler")} minHeight={56} placeholder="Instagram, Pinterest, YouTube… Her satıra bir bağlantı" /></FormField>
    <YukleAlani etiket="Referans dosyaları" yardim="Beğendiğiniz işin ekran kaydı ya da görüntüsü. Hikâyeler bir günde silinir, dosya daha güvenlidir." liste={ornekler} setListe={setOrnekler} klasor={`${klasor}/ornek`} {...{ mesgul, setMesgul }} />
    <FormField label="Referanstaki neyi beğendiniz?"><Textarea value={f.aciklama} onChange={d("aciklama")} minHeight={60} placeholder="Renk, yazı, kurgu, geçiş, müzik…" /></FormField>
    <YukleAlani etiket={tip === "tasarim" ? "Fotoğraflar" : "Çekimler ve fotoğraflar"} yardim="Bu işte kullanılacak kendi görüntülerimiz." liste={cekim} setListe={setCekim} grup="cekim" {...ortak} />
    <FormField label="Dosyalar çok büyükse klasörü"><Input value={dt.klasor} onChange={dd("klasor")} placeholder="Örn. Masaüstü / Bianca çekimi" /><div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 6 }}>Yüklemek yerine Egemen'in bilgisayarına ya da taşınabilir diske koyup klasörün adını yazın.</div></FormField>
    <YukleAlani etiket="Logo" yardim="Mümkünse arka planı boş PNG." liste={logo} setListe={setLogo} grup="logo" kabul="image/*,.svg,.ai,.pdf,.psd" {...ortak} />
    {sesli && <><YukleAlani etiket="Müzik dosyası" yardim="Kesmeler bu parçanın vuruşuna oturtulur." liste={muzik} setListe={setMuzik} grup="muzik" kabul="audio/*,video/*" {...ortak} />
      <FormField label="Dosya yoksa parçanın adı"><Input value={dt.muzik} onChange={dd("muzik")} placeholder="Sanatçı ve parça adı" /></FormField></>}
    <ModalActions onClose={() => mesgul ? swalAlert("Yükleme sürüyor, bitmesini bekleyin.") : kapat()} onSave={kaydet} saveLabel={mesgul ? "Bekleyin…" : "Kaydet"} />
  </Modal>;
}

function Istek({ a, clients, duzenle, yenile }) {
  const [urller, setUrller] = useState({});
  const [revize, setRevize] = useState(null);
  const yollar = [...(a.sonuclar || []), ...(a.ornekler || []), ...(a.gorseller || [])].map(d => d.yol).join("|");
  useEffect(() => { let iptal = false; imzala(yollar ? yollar.split("|") : []).then(u => { if (!iptal) setUrller(u); }); return () => { iptal = true; }; }, [yollar]);
  const yaz = async (satir) => { const { data, error } = await supabase.from("afis_istekleri").update({ ...satir, updated_at: new Date().toISOString() }).eq("id", a.id).select("id"); if (error || !data?.length) swalAlert("Kaydedilemedi" + (error ? ": " + error.message : "")); else setRevize(null); yenile(); };
  const tip = isTuru(a), dt = a.detay || {}, eksik = a.durum === "onaylandi" || a.durum === "iptal" || a.sonuclar?.length ? [] : eksikler(a);
  const bilgi = [dt.sahne, dt.gun && gunYaz(dt.gun), dt.saat, dt.telefon, dt.mekan].filter(Boolean).join(" · ");
  const [durum, renk] = DURUM[a.durum], musteri = clients.find(c => c.id === a.client_id);
  const alt = { fontSize: 12.5, fontWeight: 700, color: T.textPrimary, marginTop: 14 };
  return <div style={{ background: T.bgCard, border: `1.5px solid ${T.cardBorder}`, borderRadius: 16, padding: "16px 18px", marginBottom: 12 }}>
    <div style={{ display: "flex", gap: "4px 12px", flexWrap: "wrap", alignItems: "baseline" }}><div style={{ fontSize: 15.5, fontWeight: 800, color: T.textPrimary }}>{a.baslik}</div><span style={{ fontSize: 12.5, fontWeight: 700, color: T[renk] }}>{durum}</span></div>
    <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 3 }}>{[musteri?.name, TURLER[tip].ad + (tip === "afis" && dt.bicim ? `, ${dt.bicim}` : tip === "video" && dt.sure ? `, ${dt.sure}` : tip === "tasarim" && dt.adet ? `, ${dt.adet} görsel` : ""), a.olcu.replace("x", " × "), a.teslim && `teslim ${new Date(a.teslim + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long" })}`].filter(Boolean).join(" · ")}</div>
    {eksik.length > 0 && <div style={{ fontSize: 13, color: T.amberText, marginTop: 8 }}><b>Eksik:</b> {eksik.join(", ")}</div>}
    {a.sonuclar?.length > 0 && <><div style={alt}>Hazırlanan tasarım</div><Dosyalar liste={a.sonuclar} urller={urller} /></>}
    {(a.ornekler?.length > 0 || a.ornek_linkler?.length > 0) && <><div style={alt}>Referans</div>{a.ornek_linkler.map(l => <div key={l} style={{ fontSize: 13, overflowWrap: "anywhere" }}>{/^https?:\/\//.test(l) ? <a href={l} target="_blank" rel="noopener noreferrer" style={{ color: T.amberText }}>{l}</a> : l}</div>)}<Dosyalar liste={a.ornekler} urller={urller} /></>}
    {[["cekim", "Çekimler ve fotoğraflar"], ["logo", "Logo"], ["muzik", "Müzik"]].map(([g, b]) => grubu(a, g).length > 0 && <div key={g}><div style={alt}>{b}</div><Dosyalar liste={grubu(a, g)} urller={urller} /></div>)}
    {[["Bilgiler", bilgi], ["Yazılar", a.yazilar], ["Referansta beğenilen", a.aciklama], ["Çekim klasörü", dt.klasor], ["Müzik", dt.muzik], ["Revize notu", a.revize]].map(([b, m]) => m && <div key={b} style={{ fontSize: 13.5, lineHeight: 1.5, color: T.textSecondary, whiteSpace: "pre-wrap", overflowWrap: "anywhere", marginTop: 10 }}><b style={{ color: T.textPrimary }}>{b}:</b> {m}</div>)}
    {revize !== null && <div style={{ marginTop: 12 }}><Textarea value={revize} onChange={e => setRevize(e.target.value)} minHeight={64} placeholder="Neyi değiştirelim?" /></div>}
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
      {revize !== null ? <><Btn variant="primary" onClick={() => revize.trim() ? yaz({ durum: "revize", revize: revize.trim() }) : swalAlert("Neyin değişeceğini yazın")}>Revizeyi gönder</Btn><Btn onClick={() => setRevize(null)}>Vazgeç</Btn></> : <>
        {a.durum === "onayda" && <><Btn variant="primary" onClick={() => yaz({ durum: "onaylandi" })}>Onayla</Btn><Btn onClick={() => setRevize("")}>Revize ver</Btn></>}
        <Btn onClick={() => duzenle(a)}>Düzenle</Btn>
        {a.durum !== "iptal" && a.durum !== "onaylandi" && <Btn onClick={async () => { if (await swalConfirm("Bu tasarım isteği iptal edilsin mi?")) yaz({ durum: "iptal" }); }}>İptal et</Btn>}
      </>}
    </div>
  </div>;
}

export default function AfisStudyoPage({ clients, currentStaff }) {
  const [liste, setListe] = useState(null);
  const [hata, setHata] = useState("");
  const [form, setForm] = useState(null);
  const [biten, setBiten] = useState(false);
  const yenile = useCallback(async () => { const { data, error } = await supabase.from("afis_istekleri").select("*").order("created_at", { ascending: false }); if (error) setHata(error.message); else { setHata(""); setListe(data); } }, []);
  useEffect(() => { yenile(); }, [yenile]);
  const bitti = (a) => a.durum === "onaylandi" || a.durum === "iptal", goster = (liste || []).filter(a => bitti(a) === biten);
  return <div style={{ maxWidth: 900 }}>
    <div style={{ fontSize: 14, lineHeight: 1.5, color: T.textSecondary, marginBottom: 12 }}>Ne istiyorsunuz? Seçin, referansınızı ve dosyalarınızı ekleyin.</div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12, marginBottom: 22 }}>
      {Object.entries(TURLER).map(([k, t]) => <button key={k} type="button" onClick={() => setForm({ is_turu: k })} style={{ textAlign: "left", background: T.bgCard, border: `1.5px solid ${T.cardBorder}`, borderRadius: 16, padding: "16px 18px", cursor: "pointer", font: "inherit", color: T.textPrimary }}>
        <div aria-hidden="true" style={{ fontSize: 24 }}>{t.simge}</div>
        <div style={{ fontSize: 16, fontWeight: 800, marginTop: 6 }}>{t.ad} iste</div>
        <div style={{ fontSize: 13, lineHeight: 1.45, color: T.textMuted, marginTop: 4 }}>{t.acik}</div>
      </button>)}
    </div>
    <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 12 }}>
      <div style={{ flex: 1, fontSize: 15, fontWeight: 800, color: T.textPrimary }}>{biten ? "Biten işler" : "Devam eden işler"}</div>
      <Btn onClick={() => setBiten(!biten)}>{biten ? "Devam edenler" : "Bitenler"}</Btn>
    </div>
    {hata && <div style={{ fontSize: 13.5, color: T.redText }}>Yüklenemedi: {hata}</div>}
    {!liste ? !hata && <div style={{ fontSize: 13.5, color: T.textMuted }}>Yükleniyor…</div> : goster.length ? goster.map(a => <Istek key={a.id} a={a} clients={clients} duzenle={setForm} yenile={yenile} />) : <div style={{ textAlign: "center", padding: "44px 20px", border: `1.5px dashed ${T.borderLight}`, borderRadius: 16, color: T.textMuted, fontSize: 13.5 }}>{biten ? "Biten iş yok." : "Henüz istek yok."}</div>}
    {form && <Form key={form.id || "yeni"} ilk={form} {...{ clients, currentStaff, yenile }} kapat={() => setForm(null)} />}
  </div>;
}
