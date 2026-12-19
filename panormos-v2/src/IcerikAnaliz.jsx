import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";
import { T } from "./theme";
import { Btn, panelFetch, swalAlert } from "./App.jsx";

// Müşteri → Instagram sekmesi: yapay zekâ içerik analizi.
// Son 6 ayın paylaşımlarına bakar; ne tutuyor, ne tutmuyor, tasarım nasıl olmalı ve müşteriye özel 10 fikir.
const TUR = { reels: "🎬 Reels", post: "📷 Post", carousel: "🖼️ Kaydırmalı", story: "⭕ Hikaye" };
const GUVEN = { dusuk: "Veri az, temkinli değerlendirin", orta: "Orta güven", yuksek: "Yüksek güven" };
const sayi = (n) => Number(n || 0).toLocaleString("tr-TR");
const fikirMetni = (f) => [f.neden && `Neden: ${f.neden}`, f.nasil && `Nasıl yapılacak: ${f.nasil}`, f.gorsel_yazisi && `Görseldeki yazı: ${f.gorsel_yazisi}`, f.aciklama && `Paylaşım açıklaması:\n${f.aciklama}`].filter(Boolean).join("\n\n");

// Reklam verilen paylaşımlar analize katılmaz. Otomatik bulunur; eksik ya da yanlışsa buradan elle düzeltilir.
function ReklamAyrimi({ client, hesap, kilitli }) {
  const [acik, setAcik] = useState(false);
  const [veri, setVeri] = useState(null);
  const [elle, setElle] = useState({});
  const [mesgul, setMesgul] = useState("");
  const [hata, setHata] = useState("");
  const getir = async (yenile) => {
    setMesgul("Meta'daki reklamlara bakılıyor…"); setHata("");
    try {
      const r = await panelFetch(`/.netlify/functions/planlayici?islem=reklamli&client=${client.id}${hesap ? `&ig=${hesap}` : ""}${yenile ? "&yenile=1" : ""}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Hata ${r.status}`);
      setVeri(j); setElle(j.elle || {});
    } catch (e) { setHata("Reklam listesi alınamadı: " + e.message); }
    setMesgul("");
  };
  const otomatikMi = (p) => !!p.kaynak || !!p.supheli;
  const degistir = async (p, deger) => {
    const yeni = { ...elle, [p.id]: deger };
    if (deger === otomatikMi(p)) delete yeni[p.id]; // otomatik sonuca dönünce elle işaret kalkar
    setElle(yeni); setMesgul("Kaydediliyor…"); setHata("");
    try {
      const r = await panelFetch("/.netlify/functions/planlayici", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ islem: "reklamli-yaz", client: client.id, ig: hesap || null, elle: yeni }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Hata ${r.status}`);
    } catch (e) { setElle(elle); setHata("İşaret kaydedilemedi: " + e.message); }
    setMesgul("");
  };
  const isaretli = (p) => typeof elle[p.id] === "boolean" ? elle[p.id] : otomatikMi(p);
  const liste = [...(veri?.paylasimlar || [])].sort((a, b) => b.izlenme - a.izlenme);
  const neden = (p) => typeof elle[p.id] === "boolean" ? (elle[p.id] ? "Reklam diye işaretlendi" : "Reklam değil diye işaretlendi") : p.kaynak ? "Meta'da reklamı var" : p.supheli ? "Reklam olabilir: çok izlenmiş, etkileşimi düşük" : "";
  return <div style={{ marginTop: 12, borderTop: `1px solid ${T.border}`, paddingTop: 10 }}>
    <button type="button" aria-expanded={acik} onClick={() => { setAcik(!acik); if (!acik && !veri && !mesgul) getir(false); }} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", font: "inherit", fontSize: 12.5, fontWeight: 700, color: T.indigoText, textAlign: "left" }}>{acik ? "▾" : "▸"} Reklam verilen paylaşımları kontrol et{veri ? ` (${liste.filter(isaretli).length} tanesi analize katılmıyor)` : ""}</button>
    {acik && <>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 12, color: T.textMuted, lineHeight: 1.5, margin: "8px 0" }}>
        <span style={{ flex: 1, minWidth: 240 }}>İşaretli paylaşımlar reklamla izlendiği için analize katılmaz. Reklam verdiğiniz başka paylaşım varsa işaretleyin, sonra yeniden analiz edin.{veri?.eksikAy > 0 ? ` ${veri.eksikAy} ayın paylaşımları henüz yüklenmedi.` : ""}</span>
        {mesgul ? <span role="status">{mesgul}</span> : <Btn onClick={() => getir(true)}>Reklamları yeniden tara</Btn>}
      </div>
      {hata && <div role="alert" style={{ fontSize: 12, color: T.redText, marginBottom: 8 }}>{hata}</div>}
      <div style={{ maxHeight: 380, overflowY: "auto" }}>{liste.map(p => <label key={p.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "7px 4px", borderTop: `1px solid ${T.border}`, cursor: "pointer", fontSize: 12, color: T.textPrimary }}>
        <input type="checkbox" checked={!!isaretli(p)} disabled={!!mesgul || kilitli} onChange={e => degistir(p, e.target.checked)} />
        {p.gorsel && <img src={p.gorsel} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = "none"; }} style={{ width: 34, height: 34, objectFit: "cover", borderRadius: 6 }} />}
        <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.aciklama || "(açıklama yok)"}</span><span style={{ fontSize: 11, color: T.textMuted }}>{new Date(p.tarih).toLocaleDateString("tr-TR")} · {(TUR[p.tur] || "").replace(/^\S+\s/, "")}{neden(p) ? " · " : ""}<b style={{ color: T.amberText }}>{neden(p)}</b></span></span>
        <span style={{ whiteSpace: "nowrap", fontWeight: 700 }}>{sayi(p.izlenme)}</span>
        {p.baglanti && <a href={p.baglanti} target="_blank" rel="noreferrer" style={{ color: T.indigoText, fontSize: 11 }}>Aç</a>}
      </label>)}</div>
    </>}
  </div>;
}

export default function IcerikAnaliz({ client, hesap, currentStaff }) {
  const [kayit, setKayit] = useState(undefined); // undefined: yükleniyor, null: henüz analiz yok
  const [asama, setAsama] = useState("");
  const [hata, setHata] = useState("");
  const [acik, setAcik] = useState(null);
  const [kaydedilen, setKaydedilen] = useState({});
  const [kopya, setKopya] = useState(null);
  const tur = useRef(0); // müşteri/hesap değişince eski sorgular bırakılır

  const oku = async (benim) => {
    const { data, error } = await supabase.from("ig_istatistik_onbellek").select("veri").eq("client_id", client.id).eq("ay", hesap ? `analiz#${hesap}` : "analiz").maybeSingle();
    if (benim !== tur.current) return;
    if (error) setHata("Kayıtlı analiz okunamadı: " + error.message);
    setKayit(data?.veri || null);
  };
  useEffect(() => {
    const benim = ++tur.current;
    setKayit(undefined); setAsama(""); setHata(""); setAcik(null); setKaydedilen({});
    oku(benim);
    return () => { tur.current++; };
  }, [client.id, hesap]);

  const baslat = async () => {
    const benim = tur.current;
    setHata(""); setAsama("Başlatılıyor");
    try {
      const r = await panelFetch("/.netlify/functions/planlayici", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ islem: "icerik-analiz", client: client.id, ig: hesap || null }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Hata ${r.status}`);
      const son = Date.now() + 10 * 60000;
      for (;;) {
        await new Promise(b => setTimeout(b, 4000));
        if (benim !== tur.current) return;
        if (Date.now() > son) throw new Error("Analiz beklenenden uzun sürdü. Birkaç dakika sonra sayfayı yenileyip bakın.");
        let d;
        try { const y = await panelFetch(`/.netlify/functions/yapay-zeka?islem=durum&is=${j.is}`); if (!y.ok) continue; d = await y.json(); } catch (e) { continue; }
        if (benim !== tur.current) return;
        if (d.durum === "hata") throw new Error(d.hata || "Analiz yapılamadı.");
        if (d.durum === "tamam") break;
        if (d.asama) setAsama(d.asama);
      }
      await oku(benim);
      if (benim === tur.current) { setKaydedilen({}); setAcik(null); }
    } catch (e) { if (benim === tur.current) setHata(e.message); }
    if (benim === tur.current) setAsama("");
  };

  const fikirKaydet = async (f, i) => {
    setKaydedilen(k => ({ ...k, [i]: "bekle" }));
    const { error } = await supabase.from("ideas").insert({ title: f.baslik, description: fikirMetni(f), category: (TUR[f.tur] || "").replace(/^\S+\s/, ""), status: "planned", created_by: currentStaff?.name || "", client_name: client.name });
    if (error) { setKaydedilen(k => ({ ...k, [i]: null })); swalAlert("Fikir kaydedilemedi: " + error.message); return; }
    setKaydedilen(k => ({ ...k, [i]: "tamam" }));
  };
  const kopyala = async (f, i) => { try { await navigator.clipboard.writeText(`${f.baslik}\n\n${fikirMetni(f)}`); setKopya(i); setTimeout(() => setKopya(null), 1500); } catch (e) { swalAlert("Kopyalanamadı."); } };

  const kutu = { border: `1px solid ${T.border}`, borderRadius: 12, padding: 14, background: T.bgCard };
  const baslik = { fontSize: 13, fontWeight: 800, color: T.textPrimary, marginBottom: 10 };
  const yazi = { fontSize: 12.5, color: T.textSecondary, lineHeight: 1.55 };
  const s = kayit?.sonuc;
  const no = Object.fromEntries((kayit?.paylasimlar || []).map(p => [p.no, p]));
  const izgara = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(300px,100%),1fr))", gap: 12, marginTop: 12 };

  const bulgular = (ad, liste, renk) => liste?.length > 0 && <div style={{ ...kutu, borderTop: `3px solid ${renk}` }}>
    <div style={baslik}>{ad}</div>
    {liste.map((b, i) => <div key={i} style={{ padding: "10px 0", borderTop: i ? `1px solid ${T.border}` : "none" }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: T.textPrimary, lineHeight: 1.4 }}>{b.baslik}</div>
      <div style={{ ...yazi, marginTop: 3 }}>{b.neden}</div>
      {b.kanit && <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 4, lineHeight: 1.5 }}>{b.kanit}</div>}
      {b.paylasimlar.some(n => no[n]) && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>{b.paylasimlar.filter(n => no[n]).slice(0, 5).map(n => { const p = no[n]; return <a key={n} href={p.baglanti || undefined} target="_blank" rel="noreferrer" title={`${p.tarih} · ${sayi(p.izlenme)} görüntülenme`} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: T.textPrimary, textDecoration: "none", background: T.bgInput, border: `1px solid ${T.border}`, borderRadius: 8, padding: "4px 8px 4px 4px" }}>
        {p.gorsel && <img src={p.gorsel} alt="" onError={e => { e.currentTarget.style.display = "none"; }} style={{ width: 30, height: 30, objectFit: "cover", borderRadius: 5 }} />}
        <span style={{ paddingLeft: 4 }}>{sayi(p.izlenme)} izlenme</span></a>; })}</div>}
    </div>)}
  </div>;
  const maddeler = (ad, liste, renk) => liste?.length > 0 && <div style={{ ...kutu, borderTop: `3px solid ${renk}` }}><div style={baslik}>{ad}</div><ul style={{ ...yazi, margin: 0, paddingLeft: 18 }}>{liste.map((m, i) => <li key={i} style={{ marginBottom: 6 }}>{m}</li>)}</ul></div>;

  return <div style={{ border: `1px solid ${T.border}`, borderRadius: 14, padding: 16, marginBottom: 16, background: T.bgSurface }}>
    <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: 220 }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: T.textPrimary }}>✨ Yapay zekâ içerik analizi</div>
        <div style={{ fontSize: 12, color: T.textMuted, marginTop: 3, lineHeight: 1.5 }}>{s ? `${new Date(kayit.tarih).toLocaleString("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} · son 6 ayda ${kayit.ozet?.paylasim} paylaşım${kayit.ozet?.reklamli + kayit.ozet?.supheli > 0 ? `, reklam verilen ${kayit.ozet.reklamli + kayit.ozet.supheli} tanesi çıkarıldı` : ""}, ${kayit.bakilanGorsel} tasarıma bakıldı` : "Son 6 ayın paylaşımlarına ve tasarımlarına bakar; ne tuttuğunu söyler, bu müşteriye özel 10 fikir çıkarır."}</div>
      </div>
      <Btn variant="primary" onClick={baslat} disabled={!!asama || kayit === undefined}>{asama ? "Hazırlanıyor…" : s ? "Yeniden analiz et" : "Analiz et"}</Btn>
    </div>
    {asama && <div role="status" style={{ fontSize: 12.5, color: T.indigoText, background: T.indigoDim, padding: "10px 12px", borderRadius: 10, marginTop: 12 }}>{asama}… 1-3 dakika sürebilir, bu sekmede kalın.</div>}
    {hata && <div role="alert" style={{ fontSize: 12.5, color: T.redText, background: T.redDim, padding: "10px 12px", borderRadius: 10, marginTop: 12 }}>{hata}</div>}
    {kayit !== undefined && <ReklamAyrimi key={`${client.id}#${hesap}`} client={client} hesap={hesap} kilitli={!!asama} />}
    {s && <>
      <div style={{ fontSize: 13.5, color: T.textPrimary, lineHeight: 1.6, marginTop: 14 }}>{s.ozet}</div>
      <div style={{ fontSize: 12, color: s.guven === "dusuk" ? T.amberText : T.textMuted, marginTop: 6, lineHeight: 1.5 }}><b>{GUVEN[s.guven]}.</b> {s.guven_notu}{kayit.okunamayanAy > 0 ? ` ${kayit.okunamayanAy} ayın verisi Instagram'dan alınamadı.` : ""}</div>
      <div style={izgara}>{bulgular("Tutan içerikler", s.tutanlar, T.greenText)}{bulgular("Tutmayan içerikler", s.tutmayanlar, T.redText)}</div>
      <div style={izgara}>{maddeler("Tasarımda yapın", s.tasarim_yap, T.greenText)}{maddeler("Tasarımda yapmayın", s.tasarim_yapma, T.redText)}</div>
      {s.zamanlama && <div style={{ ...kutu, marginTop: 12 }}><div style={{ ...baslik, marginBottom: 4 }}>Ne zaman paylaşmalı</div><div style={yazi}>{s.zamanlama}</div></div>}
      <div style={{ ...baslik, fontSize: 14, margin: "18px 0 8px" }}>{client.name} için {s.fikirler.length} fikir</div>
      {s.fikirler.map((f, i) => <div key={i} style={{ ...kutu, padding: 0, marginBottom: 8 }}>
        <button type="button" aria-expanded={acik === i} onClick={() => setAcik(acik === i ? null : i)} style={{ width: "100%", display: "flex", gap: 10, alignItems: "center", padding: "12px 14px", background: "none", border: "none", cursor: "pointer", textAlign: "left", font: "inherit" }}>
          <span style={{ fontSize: 12, fontWeight: 800, color: T.textMuted, width: 18 }}>{i + 1}</span>
          <span style={{ flex: 1, fontSize: 13, fontWeight: 700, color: T.textPrimary, lineHeight: 1.4 }}>{f.baslik}</span>
          <span style={{ fontSize: 11, fontWeight: 700, color: T.indigoText, background: T.indigoDim, borderRadius: 7, padding: "4px 8px", whiteSpace: "nowrap" }}>{TUR[f.tur]}</span>
          <span style={{ color: T.textMuted }}>{acik === i ? "▾" : "▸"}</span>
        </button>
        {acik === i && <div style={{ padding: "0 14px 14px 42px" }}>
          {[["Neden", f.neden], ["Nasıl yapılacak", f.nasil], ["Görseldeki yazı", f.gorsel_yazisi], ["Paylaşım açıklaması", f.aciklama]].filter(x => x[1]).map(([ad, m]) => <div key={ad} style={{ marginBottom: 10 }}><div style={{ fontSize: 11, fontWeight: 700, color: T.textMuted, marginBottom: 2 }}>{ad}</div><div style={{ ...yazi, color: T.textPrimary, whiteSpace: "pre-wrap" }}>{m}</div></div>)}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Btn variant="primary" onClick={() => fikirKaydet(f, i)} disabled={!!kaydedilen[i]}>{kaydedilen[i] === "tamam" ? "✓ Fikirler'e eklendi" : "💡 Fikirler'e ekle"}</Btn>
            <Btn onClick={() => kopyala(f, i)}>{kopya === i ? "✓ Kopyalandı" : "Kopyala"}</Btn>
          </div>
        </div>}
      </div>)}
    </>}
  </div>;
}
