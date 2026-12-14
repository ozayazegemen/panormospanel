import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { T } from "./theme";
import { Btn, Input, Select, Textarea, Modal, FormField, swalAlert, swalConfirm } from "./App.jsx";
import { depoyaYukleIlerlemeli } from "./Planlayici.jsx";
import { PORTFOLYO_KATEGORILER } from "./Site.jsx";

// Panel → Portfolyo (yalnız yönetici): yaptığımız işler. Yayındakiler panormosmedya.com/portfolyo sayfasında görünür;
// Soğuk Arama mesajlarındaki bağlantı da bu sayfaya gider.
// Kayıtlar "portfolyo" tablosunda, dosyalar herkese açık "portfolyo" deposunda durur (supabase/portfolyo-kurulum.sql).
// Dosyalar olduğu gibi yüklenir: kırpılmaz, küçültülmez. İlk dosya kapaktır.

const DEPO = "portfolyo";
const BOS = { id: null, baslik: "", musteri: "", kategori: PORTFOLYO_KATEGORILER[0], aciklama: "", baglanti: "", medya: [], yayinda: false };
const dosyaTuru = (f) => (/^video\//.test(f.type) ? "video" : /^image\//.test(f.type) ? "resim" : "");
const depoAdresi = (yol) => supabase.storage.from(DEPO).getPublicUrl(yol).data.publicUrl;
const mb = (b) => (b / 1048576).toFixed(1).replace(".", ",") + " MB";

function Medya({ m, style }) {
  return m.tur === "video"
    ? <video src={m.url + "#t=0.1"} muted playsInline preload="metadata" style={{ display: "block", ...style }} />
    : <img src={m.url} alt="" loading="lazy" style={{ display: "block", ...style }} />;
}

export default function PortfolyoPage() {
  const [isler, setIsler] = useState(null);
  const [kurulumYok, setKurulumYok] = useState(false);
  const [taslak, setTaslak] = useState(null);
  const [bekle, setBekle] = useState(false);
  const [yukleme, setYukleme] = useState(null); // { sira, toplam, yuzde, ad }
  const [musteriler, setMusteriler] = useState([]);

  const yukle = async () => {
    const { data, error } = await supabase.from("portfolyo").select("*").order("sira", { ascending: true }).order("created_at", { ascending: false });
    setKurulumYok(!!error);
    setIsler(data || []);
  };
  useEffect(() => {
    yukle();
    supabase.from("clients").select("name").then(({ data }) => setMusteriler([...new Set((data || []).map(c => c.name).filter(Boolean))].sort((a, b) => a.localeCompare(b, "tr"))));
  }, []);

  const kaydet = async (yayinla) => {
    const t = taslak;
    if (!t.baslik.trim()) return swalAlert("İşin başlığını yazın.");
    if (!t.medya.length) return swalAlert("En az bir görsel ya da video ekleyin.");
    const baglanti = t.baglanti.trim();
    if (baglanti && !/^https?:\/\//i.test(baglanti)) return swalAlert("Bağlantı https:// ile başlamalı (ör. Instagram gönderisinin adresi).");
    setBekle(true);
    const kayit = { baslik: t.baslik.trim(), musteri: t.musteri.trim(), kategori: t.kategori, aciklama: t.aciklama.trim(), baglanti, medya: t.medya, kapak: t.medya[0]?.url || null, yayinda: yayinla, guncellenme: new Date().toISOString() };
    const sonuc = t.id
      ? await supabase.from("portfolyo").update(kayit).eq("id", t.id)
      // Yeni iş listenin başına gelir
      : await supabase.from("portfolyo").insert({ ...kayit, sira: Math.min(0, ...(isler || []).map(x => x.sira || 0)) - 1 });
    setBekle(false);
    if (sonuc.error) return swalAlert("Kaydedilemedi: " + sonuc.error.message);
    setTaslak(null);
    yukle();
  };

  const dosyalariSec = async (e) => {
    const dosyalar = [...(e.target.files || [])]; e.target.value = "";
    const uygun = dosyalar.filter(dosyaTuru);
    if (uygun.length < dosyalar.length) swalAlert("Yalnızca görsel ve video dosyaları eklenebilir; diğerleri atlandı.");
    for (let i = 0; i < uygun.length; i++) {
      const f = uygun[i];
      const uzanti = (f.name.match(/\.([a-z0-9]{2,5})$/i)?.[1] || (dosyaTuru(f) === "video" ? "mp4" : "jpg")).toLowerCase();
      const yol = `is/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${uzanti}`;
      setYukleme({ sira: i + 1, toplam: uygun.length, yuzde: 0, ad: f.name, boyut: f.size });
      try {
        await depoyaYukleIlerlemeli(DEPO, yol, f, (oran) => setYukleme(y => y && { ...y, yuzde: Math.round(oran * 100) }));
        const yeni = { url: depoAdresi(yol), yol, tur: dosyaTuru(f) };
        setTaslak(t => t && { ...t, medya: [...t.medya, yeni] });
      } catch (h) {
        swalAlert(`"${f.name}" yüklenemedi: ${/bucket not found/i.test(h.message) ? "Portfolyo deposu henüz kurulmamış." : h.message}`);
      }
    }
    setYukleme(null);
  };
  const tasi = (i, yon) => setTaslak(t => { const m = [...t.medya]; const j = i + yon; if (j < 0 || j >= m.length) return t; [m[i], m[j]] = [m[j], m[i]]; return { ...t, medya: m }; });
  const cikar = (i) => setTaslak(t => ({ ...t, medya: t.medya.filter((_, k) => k !== i) }));

  const sil = async (x) => {
    if (!(await swalConfirm(`"${x.baslik}" portfolyodan kalıcı olarak silinecek, dosyaları da silinir. Emin misiniz?`))) return;
    const { error } = await supabase.from("portfolyo").delete().eq("id", x.id);
    if (error) return swalAlert("Silinemedi: " + error.message);
    const yollar = (x.medya || []).map(m => m.yol).filter(Boolean);
    if (yollar.length) await supabase.storage.from(DEPO).remove(yollar);
    yukle();
  };
  const yayinDegistir = async (x) => {
    const { error } = await supabase.from("portfolyo").update({ yayinda: !x.yayinda, guncellenme: new Date().toISOString() }).eq("id", x.id);
    if (error) return swalAlert("Güncellenemedi: " + error.message);
    yukle();
  };
  // Sitedeki sıra: iki işin yeri değiştirilir
  const siraDegistir = async (i, yon) => {
    const l = [...isler]; const j = i + yon; if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    setIsler(l);
    await Promise.all(l.map((x, k) => (x.sira === k ? null : supabase.from("portfolyo").update({ sira: k }).eq("id", x.id))).filter(Boolean));
    yukle();
  };

  const dugme = { fontSize: 12.5, fontWeight: 600, padding: "7px 14px", borderRadius: 9, cursor: "pointer", color: T.textSecondary, border: `1px solid ${T.border}`, display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none", background: "transparent" };
  const kucuk = { fontSize: 11.5, padding: "5px 10px" };
  const kart = { background: T.bgCard, border: `1.5px solid ${T.cardBorder}`, boxShadow: T.shadow, borderRadius: 18 };

  if (!isler) return <div style={{ textAlign: "center", color: T.textMuted, padding: 40 }}>Yükleniyor...</div>;
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <div style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.55, maxWidth: 640 }}>Yayındaki işler panormosmedya.com/portfolyo sayfasında görünür. Soğuk Arama mesajlarındaki bağlantı bu sayfaya gider. Sitedeki sıralamayı oklarla değiştirebilirsiniz.</div>
        <div style={{ display: "flex", gap: 8 }}>
          <a href="/portfolyo" target="_blank" rel="noreferrer" style={dugme}>Sitede Gör ↗</a>
          <Btn variant="primary" onClick={() => setTaslak({ ...BOS, medya: [] })} disabled={kurulumYok}>+ Yeni İş</Btn>
        </div>
      </div>

      {kurulumYok ? (
        <div style={{ ...kart, padding: 24, color: T.textSecondary, fontSize: 13.5, lineHeight: 1.6 }}>Portfolyo henüz kurulmamış: veritabanında portfolyo tablosu yok. Kurulum için supabase/portfolyo-kurulum.sql dosyasının Supabase'de bir kez çalıştırılması gerekiyor.</div>
      ) : isler.length === 0 ? (
        <div style={{ ...kart, padding: "36px 24px", textAlign: "center", color: T.textMuted, fontSize: 13.5 }}>Henüz iş eklenmedi. "+ Yeni İş" ile çekimlerinizi, tasarımlarınızı ve reels'lerinizi ekleyin.</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 14 }}>
          {isler.map((x, i) => (
            <div key={x.id} style={{ ...kart, overflow: "hidden", display: "flex", flexDirection: "column" }}>
              <div style={{ position: "relative", background: "#000", aspectRatio: "4 / 5" }}>
                {x.medya?.[0] && <Medya m={x.medya[0]} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" }} />}
                <span style={{ position: "absolute", top: 8, left: 8, fontSize: 10.5, fontWeight: 700, padding: "3px 9px", borderRadius: 99, background: x.yayinda ? T.greenDim : "rgba(0,0,0,.6)", color: x.yayinda ? T.greenText : "#ddd" }}>{x.yayinda ? "Yayında" : "Taslak"}</span>
                {(x.medya?.length || 0) > 1 && <span style={{ position: "absolute", top: 8, right: 8, fontSize: 10.5, fontWeight: 700, padding: "3px 9px", borderRadius: 99, background: "rgba(0,0,0,.6)", color: "#fff" }}>{x.medya.length} dosya</span>}
              </div>
              <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: T.textPrimary }}>{x.baslik}</div>
                  <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 3 }}>{[x.kategori, x.musteri].filter(Boolean).join(" · ")}</div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: "auto" }}>
                  <Btn style={kucuk} onClick={() => setTaslak({ ...BOS, ...x, musteri: x.musteri || "", aciklama: x.aciklama || "", baglanti: x.baglanti || "", medya: x.medya || [] })}>Düzenle</Btn>
                  <Btn style={kucuk} onClick={() => yayinDegistir(x)}>{x.yayinda ? "Yayından Kaldır" : "Yayınla"}</Btn>
                  <Btn style={kucuk} onClick={() => siraDegistir(i, -1)} disabled={i === 0} title="Sitede öne al">←</Btn>
                  <Btn style={kucuk} onClick={() => siraDegistir(i, 1)} disabled={i === isler.length - 1} title="Sitede geriye al">→</Btn>
                  <Btn style={{ ...kucuk, color: T.redText }} onClick={() => sil(x)}>Sil</Btn>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {taslak && (
        <Modal title={taslak.id ? "İşi Düzenle" : "Yeni İş"} onClose={() => { if (!bekle && !yukleme) setTaslak(null); }} width={720}>
          <FormField label="Başlık"><Input placeholder="ör. Kış menüsü çekimi" value={taslak.baslik} onChange={e => setTaslak(t => ({ ...t, baslik: e.target.value.slice(0, 120) }))} /></FormField>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <FormField label="Müşteri">
              <input list="portfolyo-musteriler" placeholder="ör. Noir Kitchen" value={taslak.musteri} onChange={e => setTaslak(t => ({ ...t, musteri: e.target.value.slice(0, 80) }))} style={{ width: "100%", background: T.bgInput, border: `1px solid ${T.border}`, borderRadius: 10, padding: "10px 12px", color: T.textPrimary, fontSize: 13.5, outline: "none", fontFamily: "inherit", boxSizing: "border-box" }} />
              <datalist id="portfolyo-musteriler">{musteriler.map(m => <option key={m} value={m} />)}</datalist>
            </FormField>
            <FormField label="Kategori">
              <Select value={taslak.kategori} onChange={e => setTaslak(t => ({ ...t, kategori: e.target.value }))}>{[...new Set([...PORTFOLYO_KATEGORILER, taslak.kategori])].map(k => <option key={k} value={k}>{k}</option>)}</Select>
            </FormField>
          </div>
          <FormField label="Kısa açıklama (isteğe bağlı)"><Textarea placeholder="Ne yaptık? ör. Menüdeki 40 ürünün fotoğrafını çektik, 6 reels hazırladık." value={taslak.aciklama} onChange={e => setTaslak(t => ({ ...t, aciklama: e.target.value.slice(0, 600) }))} /></FormField>
          <FormField label="Bağlantı (isteğe bağlı: Instagram gönderisi, site)"><Input placeholder="https://www.instagram.com/p/..." value={taslak.baglanti} onChange={e => setTaslak(t => ({ ...t, baglanti: e.target.value.trim().slice(0, 300) }))} /></FormField>

          <div style={{ marginBottom: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
              <label style={{ fontSize: 11, color: T.textSecondary, fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>Görseller ve videolar</label>
              <label style={{ ...dugme, ...kucuk, opacity: yukleme ? .6 : 1 }}>{yukleme ? "Yükleniyor..." : "+ Dosya Ekle"}<input type="file" accept="image/*,video/*" multiple hidden disabled={!!yukleme} onChange={dosyalariSec} /></label>
            </div>
            {yukleme && <div style={{ fontSize: 12, color: T.textSecondary, marginBottom: 8 }}>{yukleme.toplam > 1 ? `${yukleme.sira}/${yukleme.toplam} · ` : ""}{yukleme.ad} ({mb(yukleme.boyut)}) · %{yukleme.yuzde}
              <div style={{ height: 5, borderRadius: 5, background: T.bgInput, marginTop: 5, overflow: "hidden" }}><div style={{ width: `${yukleme.yuzde}%`, height: "100%", background: T.amber, transition: "width .2s" }} /></div>
            </div>}
            {taslak.medya.length === 0 ? <div style={{ fontSize: 12.5, color: T.textMuted, padding: "18px 14px", border: `1px dashed ${T.border}`, borderRadius: 12, textAlign: "center" }}>Henüz dosya yok. Birden çok görsel ve video seçebilirsiniz; ilk dosya kapak olur.</div> : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: 8 }}>
                {taslak.medya.map((m, i) => (
                  <div key={m.yol || m.url} style={{ position: "relative", borderRadius: 10, overflow: "hidden", background: "#000", border: `1px solid ${i === 0 ? T.amber : T.border}`, aspectRatio: "4 / 5" }}>
                    <Medya m={m} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" }} />
                    {i === 0 && <span style={{ position: "absolute", top: 5, left: 5, fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 99, background: T.amber, color: "#fff" }}>Kapak</span>}
                    {m.tur === "video" && <span style={{ position: "absolute", top: 5, right: 5, fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 99, background: "rgba(0,0,0,.65)", color: "#fff" }}>▶ Video</span>}
                    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, display: "flex", justifyContent: "space-between", padding: 4, background: "linear-gradient(transparent, rgba(0,0,0,.7))" }}>
                      <button onClick={() => tasi(i, -1)} disabled={i === 0} title="Öne al" style={kucukDugme}>←</button>
                      <button onClick={() => cikar(i)} title="Kaldır" style={{ ...kucukDugme, color: "#ff8a8a" }}>✕</button>
                      <button onClick={() => tasi(i, 1)} disabled={i === taslak.medya.length - 1} title="Geriye al" style={kucukDugme}>→</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 6, lineHeight: 1.5 }}>Dosyalar olduğu gibi yüklenir; kırpılmaz, küçültülmez. Kapağı değiştirmek için istediğiniz dosyayı oklarla en başa alın.</div>
          </div>

          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20, flexWrap: "wrap" }}>
            <Btn onClick={() => setTaslak(null)} disabled={bekle || !!yukleme}>Vazgeç</Btn>
            <Btn onClick={() => kaydet(false)} disabled={bekle || !!yukleme}>Taslak Olarak Kaydet</Btn>
            <Btn variant="primary" onClick={() => kaydet(true)} disabled={bekle || !!yukleme}>{bekle ? "Kaydediliyor..." : "Kaydet ve Yayınla"}</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
const kucukDugme = { background: "rgba(0,0,0,.55)", border: "none", color: "#fff", borderRadius: 6, width: 26, height: 24, cursor: "pointer", fontSize: 12, padding: 0 };
