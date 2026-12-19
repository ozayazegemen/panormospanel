import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { T } from "./theme";
import { Btn, Textarea, swalAlert } from "./App.jsx";

// Panel → Onay: yapay zekâ ekibinin hazırladığı işler departman departman yöneticinin onayına gelir.
// Onay burada yalnızca kaydedilir; müşteriye mesaj gitmez, paylaşım yapılmaz. Tablo: supabase/ekip-kurulum.sql

const DEPARTMANLAR = [
  ["Yönetim", [["Operasyon müdürü", "Günün işlerini planlar, kimin ne yapacağını belirler"], ["Kalite denetçisi", "Biten işleri kontrol eder, hataları ve atlananları yazar"]]],
  ["Müşteri ilişkileri", [["Müşteri temsilcisi", "Müşteri mesajı, toplantı notu ve rapor özeti yazar"]]],
  ["Satış", [["Satış temsilcisi", "Aday işletme araştırır, teklif ve takip planı hazırlar"]]],
  ["Strateji ve içerik", [["Strateji uzmanı", "Aylık içerik planını hazırlar"], ["Metin yazarı", "Açıklama, slogan ve reels senaryosu yazar"]]],
  ["Sosyal medya", [["Sosyal medya uzmanı", "Paylaşım takvimini kurar, adetleri takip eder"], ["Topluluk yöneticisi", "Yorum ve mesajlara cevap taslağı yazar"]]],
  ["Tasarım", [["Sanat yönetmeni", "Tasarımları inceler, marka kurallarını yazar"], ["Grafik tasarımcı", "Post, kaydırmalı, hikâye ve afiş tasarlar"], ["Hareketli grafik tasarımcısı", "Animasyon için kare kare tarif hazırlar"]]],
  ["Çekim ve video", [["Prodüksiyon sorumlusu", "Çekim planı ve ekipman listesi hazırlar"], ["Video kurgucu", "Kurgu planı, altyazı ve kesim listesi hazırlar"]]],
  ["Dijital reklam", [["Reklam uzmanı", "Reklam planı hazırlar, sonuçları yorumlar"], ["SEO uzmanı", "Sitenin Google görünürlüğünü inceler"]]],
  ["Web ve yazılım", [["Arayüz tasarımcısı", "Site ve panel ekranları için öneri hazırlar"], ["Yazılımcı", "Hata bulur, düzeltme hazırlar"]]],
  ["Baskı", [["Baskı sorumlusu", "Baskı kontrol listesi ve matbaa teklif isteği hazırlar"]]],
  ["Muhasebe ve insan kaynakları", [["Muhasebe sorumlusu", "Fatura ve tahsilat listesini kontrol eder"], ["İnsan kaynakları sorumlusu", "İş ilanı ve görev tanımı hazırlar"]]],
];
const DURUM = { bekliyor: ["Onay bekliyor", "amberText"], onay: ["Onaylandı, sırada", "greenText"], revize: ["Düzeltilecek", "amberText"], iptal: ["Yapılmayacak", "textMuted"], bitti: ["Bitti", "greenText"] };

// Yalnızca yönetici yükler; dakikada bir ve sekmeye dönünce yenilenir
export function useOnay(yonetici) {
  const [isler, setIsler] = useState(null);
  const [hata, setHata] = useState("");
  const yenile = useCallback(async () => {
    if (!yonetici) return;
    const { data, error } = await supabase.from("ekip_isleri").select("*").order("sira");
    if (error) return setHata(error.message);
    setHata(""); setIsler(data || []);
  }, [yonetici]);
  useEffect(() => {
    yenile();
    const bak = () => { if (document.visibilityState === "visible") yenile(); };
    document.addEventListener("visibilitychange", bak);
    const t = setInterval(bak, 60000);
    return () => { document.removeEventListener("visibilitychange", bak); clearInterval(t); };
  }, [yenile]);
  return { isler, hata, yenile, bekleyen: (isler || []).filter(i => i.durum === "bekliyor").length };
}

function Is({ is, yenile }) {
  const b = is.bilgi || {}, bekliyor = is.durum === "bekliyor";
  const [secim, setSecim] = useState(is.secim || []);
  const [cevap, setCevap] = useState(is.cevap || "");
  const [revize, setRevize] = useState(false);
  const [mesgul, setMesgul] = useState(false);
  const [kopya, setKopya] = useState("");
  const sec = (s) => setSecim(x => b.coklu ? (x.includes(s) ? x.filter(y => y !== s) : [...x, s]) : [s]);
  const kaydet = async (durum) => {
    if (mesgul) return;
    if (durum === "onay" && b.secenekler?.length && !secim.length) return swalAlert("Önce bir seçenek işaretleyin");
    if (durum === "onay" && b.alanZorunlu && !cevap.trim()) return swalAlert("Önce istenen bilgiyi yazın: " + b.alan);
    if (durum === "revize" && !cevap.trim()) return swalAlert("Neyin değişmesini istediğinizi yazın");
    setMesgul(true);
    const { data, error } = await supabase.from("ekip_isleri").update({ durum, secim, cevap: cevap.trim() || null, karar_at: durum === "bekliyor" ? null : new Date().toISOString() }).eq("id", is.id).select("id");
    setMesgul(false);
    if (error || !data?.length) return swalAlert("Karar kaydedilemedi" + (error ? ": " + error.message : "; iş artık listede olmayabilir."));
    setRevize(false); await yenile();
  };
  const [ad, renk] = DURUM[is.durum] || [is.durum, "textMuted"];
  return <div style={{ borderTop: `1px solid ${T.border}`, padding: "16px 0" }}>
    <div style={{ display: "flex", gap: "4px 12px", flexWrap: "wrap", alignItems: "baseline" }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: T.textPrimary }}>{is.baslik}</div>
      {!bekliyor && <span style={{ fontSize: 12.5, fontWeight: 700, color: T[renk] }}>{ad}</span>}
      {is.acil && bekliyor && <span style={{ fontSize: 12.5, fontWeight: 700, color: T.redText }}>{is.acil}</span>}
    </div>
    {is.calisan && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2 }}>{is.calisan}</div>}
    {is.ozet && <div style={{ fontSize: 13.5, lineHeight: 1.55, color: T.textSecondary, marginTop: 6, maxWidth: 680 }}>{is.ozet}</div>}
    {is.metin && <div style={{ fontSize: 13.5, lineHeight: 1.6, color: T.textPrimary, whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: T.bgInput, border: `1px solid ${T.border}`, borderRadius: 12, padding: "12px 14px", marginTop: 10 }}>{is.metin}</div>}
    {is.sonuc && <div style={{ fontSize: 13.5, lineHeight: 1.6, whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: T.textPrimary, marginTop: 10 }}><b>Sonuç:</b> {is.sonuc}</div>}
    {b.link && /^https:\/\//.test(b.link) && <a href={b.link} target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", marginTop: 10, fontSize: 13.5, fontWeight: 700, color: T.amberText }}>{b.linkYazi || "Sayfayı aç"}</a>}
    {b.secenekler?.length > 0 && <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: T.textPrimary, marginBottom: 7 }}>{b.soru || "Seçiminiz"}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{b.secenekler.map(s => { const v = secim.includes(s); return <button key={s} type="button" aria-pressed={v} disabled={!bekliyor} onClick={() => sec(s)}
        style={{ fontSize: 13, fontWeight: 700, textAlign: "left", padding: "9px 13px", borderRadius: 11, cursor: bekliyor ? "pointer" : "default", border: `1.5px solid ${v ? T.amber : T.border}`, background: v ? T.amberDim : "transparent", color: v ? T.amberText : T.textSecondary }}>{v ? "✓ " : ""}{s}</button>; })}</div>
    </div>}
    {bekliyor && (b.alan || revize) && <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: T.textPrimary, marginBottom: 6 }}>{revize ? "Neyi değiştirelim?" : b.alan}</div>
      <Textarea value={cevap} onChange={e => setCevap(e.target.value)} minHeight={64} placeholder="" />
    </div>}
    {!bekliyor && is.cevap && <div style={{ fontSize: 13, color: T.textSecondary, marginTop: 10, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><b>Notunuz:</b> {is.cevap}</div>}
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 13 }}>
      {bekliyor ? revize ? <>
        <Btn variant="primary" disabled={mesgul} onClick={() => kaydet("revize")}>Revizeyi gönder</Btn>
        <Btn disabled={mesgul} onClick={() => setRevize(false)}>Vazgeç</Btn>
      </> : <>
        <Btn variant="primary" disabled={mesgul} onClick={() => kaydet("onay")}>{b.dugme || "Onayla"}</Btn>
        <Btn disabled={mesgul} onClick={() => setRevize(true)}>Revize ver</Btn>
        <Btn disabled={mesgul} onClick={() => kaydet("iptal")}>Yapılmasın</Btn>
      </> : is.durum !== "bitti" && <Btn disabled={mesgul} onClick={() => kaydet("bekliyor")}>Kararı geri al</Btn>}
      {b.kopya && is.metin && <Btn onClick={() => navigator.clipboard.writeText(is.metin).then(() => setKopya("Kopyalandı"), () => setKopya("Kopyalanamadı"))}>{kopya || "Metni kopyala"}</Btn>}
    </div>
  </div>;
}

export default function OnayPage({ onay }) {
  const { isler, hata, yenile } = onay;
  const [acik, setAcik] = useState(null);
  if (hata) return <div style={{ fontSize: 13.5, color: T.redText }}>İşler yüklenemedi: {hata}</div>;
  if (!isler) return <div style={{ fontSize: 13.5, color: T.textMuted }}>Yükleniyor…</div>;
  const ekstra = [...new Set(isler.map(i => i.departman))].filter(d => !DEPARTMANLAR.some(([a]) => a === d)).map(d => [d, []]);
  const say = (l, d) => l.filter(i => i.durum === d).length;
  const bekleyen = say(isler, "bekliyor");
  return <div style={{ maxWidth: 900 }}>
    <div style={{ fontSize: 14, lineHeight: 1.55, color: T.textSecondary, marginBottom: 16 }}>
      <b style={{ color: T.textPrimary }}>{bekleyen ? `${bekleyen} iş onayınızı bekliyor.` : "Onay bekleyen iş yok."}</b> Departmana tıklayınca işleri açılır. Onay vermek müşteriye mesaj göndermez, paylaşım yapmaz.
    </div>
    {[...DEPARTMANLAR, ...ekstra].map(([ad, kisiler]) => {
      const l = isler.filter(i => i.departman === ad), bek = say(l, "bekliyor"), acikMi = acik === ad, acil = l.some(i => i.acil && i.durum === "bekliyor");
      const ozet = [[say(l, "onay"), "onaylandı"], [say(l, "revize"), "düzeltilecek"], [say(l, "bitti"), "bitti"]].filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(", ");
      return <div key={ad} style={{ background: T.bgCard, border: `1.5px solid ${T.cardBorder}`, borderRadius: 16, marginBottom: 10 }}>
        <button type="button" aria-expanded={acikMi} onClick={() => setAcik(acikMi ? null : ad)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "15px 18px", background: "none", border: "none", cursor: "pointer", textAlign: "left", color: T.textPrimary, fontFamily: "inherit" }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 15.5, fontWeight: 800 }}>{ad}</span>
            <span style={{ display: "block", fontSize: 12.5, color: T.textMuted, marginTop: 2 }}>{[kisiler.length && `${kisiler.length} çalışan`, ozet].filter(Boolean).join(" · ")}</span>
          </span>
          {acil && <span style={{ fontSize: 12.5, fontWeight: 700, color: T.redText }}>Acil</span>}
          {bek > 0 && <span style={{ fontSize: 12.5, fontWeight: 800, padding: "4px 10px", borderRadius: 10, background: T.amberDim, color: T.amberText, whiteSpace: "nowrap" }}>{bek} bekliyor</span>}
          <span aria-hidden="true" style={{ fontSize: 18, color: T.textMuted, transform: acikMi ? "rotate(90deg)" : "none" }}>›</span>
        </button>
        {acikMi && <div style={{ padding: "0 18px 6px" }}>
          {kisiler.map(([k, g]) => <div key={k} style={{ fontSize: 13, lineHeight: 1.5, color: T.textSecondary, marginBottom: 6 }}><b style={{ color: T.textPrimary }}>{k}:</b> {g}</div>)}
          {l.length ? l.map(i => <Is key={`${i.id}-${i.durum}-${i.karar_at || ""}`} is={i} yenile={yenile} />) : <div style={{ borderTop: `1px solid ${T.border}`, padding: "14px 0", fontSize: 13, color: T.textMuted }}>Bu departmanda iş yok.</div>}
        </div>}
      </div>;
    })}
  </div>;
}
