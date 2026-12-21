import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";
import { T, THEME, DARK, LIGHT } from "./theme";
import { Btn, Select, StatCard, swalAlert, panelFetch, downloadPdfFromHTML, openPrintWindow, htmlToPdfBlob } from "./App.jsx";

// Panel → Raporlar: her sabah 09:00'da hazırlanan günlük rapor (dün + bugünün planı) ve müşteri hesap taraması.
// Veriyi sunucu yazar (netlify/lib/rapor.cjs), yalnızca yönetici okur. Tablo: supabase/ekip-kurulum-2.sql

const say = (n) => n === null || n === undefined ? "–" : Number(n).toLocaleString("tr-TR");
const fark = (n) => n === null || n === undefined ? "–" : n > 0 ? `+${say(n)}` : say(n);
const farkRenk = (n) => n > 0 ? T.greenText : n < 0 ? T.redText : T.textSecondary;
const gunAdi = (g, kisa) => { const [y, a, d] = g.split("-").map(Number); return new Date(y, a - 1, d).toLocaleDateString("tr-TR", kisa ? { day: "numeric", month: "long", weekday: "short" } : { day: "numeric", month: "long", weekday: "long" }); };
const guvenli = (u) => /^https:\/\//.test(u || "") ? u : null;

// Yazdır / PDF: çıktı alınırken bütün açılır satırlar açık çizilir, ekrandaki koyu renkler kâğıda uygun açık renklere çevrilir
const HepsiAcik = createContext(false);
const Secim = createContext(null); // { secili: Set, degistir(dosya) }
const kacis = (x) => String(x).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function kagitRenkleri(html) {
  const kaynak = THEME === "light" ? LIGHT : DARK;
  const hedef = { ...LIGHT, bgCard: "#FFFFFF", bgInput: "#F6F6F8", bgSurface: "#F6F6F8", cardBorder: "#DCDCE2", border: "#E6E6EA", borderLight: "#DCDCE2" };
  const s = document.createElement("span").style;
  const norm = (c) => { s.color = ""; s.color = c; return s.color; };
  for (const k of Object.keys(kaynak)) {
    if (k === "shadow" || !hedef[k]) continue;
    const a = norm(kaynak[k]);
    if (a && a !== norm(hedef[k])) html = html.split(a).join(hedef[k]);
  }
  return html;
}
function raporBelgesi(icerik, baslik, alt) {
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>${kacis(baslik)}</title><style>
@page { size: A4 portrait; margin: 12mm 0; }
* { box-sizing: border-box; box-shadow: none !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; padding: 0 30px; background: #fff; color: #0E0E14; font-family: -apple-system, "Segoe UI", Arial, sans-serif; }
.ust { border-bottom: 3px solid #F25124; padding-bottom: 10px; margin-bottom: 16px; }
.ust .logo { font-size: 13px; font-weight: 800; letter-spacing: .04em; }
.ust .logo b { color: #F25124; }
.ust h1 { margin: 6px 0 2px; font-size: 21px; }
.ust .alt { font-size: 12px; color: #4A4756; }
button { cursor: default; }
button span[aria-hidden], .r-tek { display: none !important; }
li, .r-satir, .r-kart, button { break-inside: avoid; page-break-inside: avoid; }
a { color: #C2410C; }
</style></head><body><div class="ust"><div class="logo">PANORMOS <b>MEDYA</b></div><h1>${kacis(baslik)}</h1><div class="alt">${kacis(alt)}</div></div>${kagitRenkleri(icerik)}</body></html>`;
}

function Bolum({ baslik, children }) {
  return <section style={{ background: T.bgCard, border: `1.5px solid ${T.cardBorder}`, borderRadius: 16, padding: "16px 18px", marginBottom: 14 }}>
    <h2 style={{ margin: "0 0 10px", fontSize: 16, fontWeight: 800, color: T.textPrimary }}>{baslik}</h2>{children}
  </section>;
}
const cikisZamani = () => `Çıktı alınma: ${new Date().toLocaleString("tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}`;
const dosyaAdi = (x) => String(x).replace(/[ğüşıöçĞÜŞİÖÇ]/g, c => ({ ğ: "g", ü: "u", ş: "s", ı: "i", ö: "o", ç: "c", Ğ: "G", Ü: "U", Ş: "S", İ: "I", Ö: "O", Ç: "C" })[c]).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
const kucukDugme = { background: "none", border: `1px solid ${T.border}`, borderRadius: 8, padding: "4px 9px", fontSize: 11.5, fontWeight: 700, color: T.textSecondary, cursor: "pointer", fontFamily: "inherit" };
const Satir = ({ children }) => <div className="r-satir" style={{ borderTop: `1px solid ${T.border}`, padding: "9px 0", fontSize: 13.5, lineHeight: 1.5, color: T.textSecondary, overflowWrap: "anywhere" }}>{children}</div>;
const Yok = ({ children }) => <div style={{ fontSize: 13.5, color: T.textMuted }}>{children}</div>;
const Kalin = ({ children, renk }) => <b style={{ color: renk || T.textPrimary }}>{children}</b>;
// Açılır satır: müşteri adı ve özeti görünür, tıklayınca ayrıntı açılır
// cikti verilirse satırın yanında yalnızca o satırı yazdıran / PDF yapan düğmeler çıkar: { baslik, dosya }
function Acilir({ baslik, sag, children, acikBasla = false, cikti }) {
  const [acikDurum, setAcik] = useState(acikBasla);
  const [tek, setTek] = useState(null);
  const kutu = useRef(null);
  const hepsi = useContext(HepsiAcik), acik = acikDurum || hepsi || !!tek, secim = useContext(Secim);
  useEffect(() => {
    if (!tek) return;
    const tur = tek; setTek(null);
    if (!kutu.current) return;
    const html = raporBelgesi(kutu.current.innerHTML, cikti.baslik, cikisZamani());
    if (tur === "pdf") downloadPdfFromHTML(html, dosyaAdi(cikti.dosya)); else openPrintWindow(html);
  }, [tek]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div style={{ borderTop: `1px solid ${T.border}` }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
    {cikti && secim && <input className="r-tek" type="checkbox" data-sec={cikti.dosya} aria-label={`${cikti.baslik}: seç`} checked={secim.secili.has(cikti.dosya)} onChange={() => secim.degistir(cikti.dosya)} style={{ width: 17, height: 17, accentColor: T.amber, cursor: "pointer", flexShrink: 0 }} />}
    <button type="button" aria-expanded={acik} onClick={() => setAcik(!acikDurum)} style={{ flex: 1, minWidth: 0, display: "flex", gap: 10, alignItems: "center", background: "none", border: "none", padding: "12px 0", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: T.textPrimary }}>
      <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 700 }}>{baslik}</span><span style={{ fontSize: 12.5, color: T.textSecondary, textAlign: "right" }}>{sag}</span>
      <span aria-hidden="true" style={{ color: T.textMuted, fontSize: 17, transform: acik ? "rotate(90deg)" : "none" }}>›</span>
    </button>
    {cikti && <span className="r-tek" style={{ display: "flex", gap: 6 }}>
      <button type="button" style={kucukDugme} title={`${cikti.baslik}: yazdır`} onClick={() => setTek("yazdir")}>Yazdır</button>
      <button type="button" style={kucukDugme} title={`${cikti.baslik}: PDF indir`} onClick={() => setTek("pdf")}>PDF</button>
    </span>}
    </div>
    {acik && <HepsiAcik.Provider value={hepsi || !!tek}><div ref={kutu} data-cikti-baslik={cikti?.baslik} data-cikti-dosya={cikti?.dosya} style={{ paddingBottom: 10 }}>{children}</div></HepsiAcik.Provider>}
  </div>;
}

function Gunluk({ v }) {
  const o = v.ozet, dep = Object.entries(v.dagitim || {});
  const hareketli = v.dunku.filter(r => r.paylasimlar.length || r.hikaye || r.hatalar.length || r.takipciFark), sessiz = v.dunku.filter(r => r.bagli && !hareketli.includes(r)), bagsiz = v.dunku.filter(r => !r.bagli);
  const cekim = (c) => <><Kalin>{c.saat} {c.musteri}</Kalin>: {c.is}{c.yer && `, ${c.yer}`}. {c.kisi ? `Giden: ${c.kisi}` : <Kalin renk={T.redText}>Kimin gideceği yazılmamış</Kalin>}</>;
  return <>
    {v.eksik?.length > 0 && <div style={{ fontSize: 13, color: T.redText, marginBottom: 12 }}>Okunamayan bölümler: {v.eksik.join(", ")}. Bu raporda eksik olabilir.</div>}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10, marginBottom: 16 }}>
      <StatCard label="Dün paylaşım" value={say(o.paylasim)} sub={o.hikaye ? `ve ${o.hikaye} hikâye` : ""} />
      <StatCard label="Dünkü paylaşımların izlenmesi" value={say(o.izlenme)} color={T.indigo} />
      <StatCard label="Takipçi değişimi" value={fark(o.takipciFark)} color={o.takipciFark < 0 ? T.red : T.green} />
      <StatCard label="Bugün çekim" value={say(o.bugunCekim)} color={T.violet} />
      <StatCard label="Bugün planlı paylaşım" value={say(o.bugunPaylasim)} color={T.amber} />
    </div>
    <Bolum baslik={`Bugünün planı: ${gunAdi(v.bugun)}`}>
      {v.bugunCekim.map((c, i) => <Satir key={"c" + i}>Çekim {cekim(c)}</Satir>)}
      {v.gorusmeler.map((g, i) => <Satir key={"g" + i}>Görüşme <Kalin>{g.saat} {g.firma}</Kalin>{g.yetkili && `, ${g.yetkili}`}</Satir>)}
      {v.bugunPlan.map((p, i) => <Satir key={"p" + i}>Paylaşım <Kalin>{p.saat} {p.musteri}</Kalin>: {p.tur}{p.aciklama && `, ${p.aciklama}`}</Satir>)}
      {!v.bugunCekim.length && !v.gorusmeler.length && !v.bugunPlan.length && <Yok>Bugün için kayıtlı çekim, görüşme ya da paylaşım yok.</Yok>}
      {v.insanlar.map(k => <Satir key={k.ad}><Kalin>{k.ad}</Kalin>{k.isler.map((x, i) => <div key={i}>{x}</div>)}</Satir>)}
    </Bolum>
    <Bolum baslik="Müdürün iş dağıtımı">
      {dep.length ? dep.map(([d, l]) => <Acilir key={d} baslik={d} cikti={{ baslik: `${d}: ${gunAdi(v.bugun)} iş dağıtımı`, dosya: `${d}-is-dagitimi-${v.bugun}` }} sag={`${l.length} iş${l.some(x => x.acil) ? ", acil var" : ""}`} acikBasla={l.some(x => x.acil)}>
        {[...l].sort((a, b) => b.acil - a.acil).map((x, i) => <div key={i} style={{ fontSize: 13.5, lineHeight: 1.5, color: T.textSecondary, padding: "4px 0" }}>{x.acil && <Kalin renk={T.redText}>Acil: </Kalin>}{x.is}</div>)}
      </Acilir>) : <Yok>Bugün dağıtılacak açık iş bulunmadı.</Yok>}
    </Bolum>
    <Bolum baslik="Önümüzdeki 7 günün çekimleri ve içerikleri">
      {v.cekimTakvimi.length ? v.cekimTakvimi.map((c, i) => <Satir key={i}>
        <Kalin>{gunAdi(c.gun, true)}</Kalin> · {cekim(c)}
        {c.not && <div>Not: {c.not}</div>}
        {c.fikirler.length ? <div>Çekilebilecek fikirler: {c.fikirler.map(f => f.baslik).join(" · ")}</div> : !c.not && <div style={{ color: T.redText }}>İçerik hazır değil, bu müşteri için bekleyen fikir yok.</div>}
      </Satir>) : <Yok>Önümüzdeki 7 gün için kayıtlı çekim yok.</Yok>}
    </Bolum>
    <Bolum baslik={`Dün müşterilerde ne oldu: ${gunAdi(v.dun)}`}>
      {v.yapilamayan.map((p, i) => <Satir key={i}><Kalin renk={T.redText}>Paylaşılamadı:</Kalin> {p.musteri}, {p.zaman} {p.tur}. {p.hata}</Satir>)}
      {v.dunCekim.map((c, i) => <Satir key={"d" + i}>Çekim {cekim(c)} · {c.bitti ? "Yapıldı" : <Kalin renk={T.redText}>Yapıldı diye işaretlenmemiş</Kalin>}</Satir>)}
      {hareketli.map(r => <Acilir key={r.id} baslik={r.musteri} cikti={{ baslik: `${r.musteri}: ${gunAdi(v.dun)}`, dosya: `${r.musteri}-${v.dun}` }} sag={<>{r.paylasimlar.length} paylaşım{r.hikaye ? `, ${r.hikaye} hikâye` : ""} · takipçi <span style={{ color: farkRenk(r.takipciFark), fontWeight: 700 }}>{fark(r.takipciFark)}</span></>}>
        {r.takipci !== null && <div style={{ fontSize: 13, color: T.textSecondary }}>Toplam {say(r.takipci)} takipçi{r.takipciHafta && `, son ${r.takipciHafta.gun} günde ${fark(r.takipciHafta.fark)}`}</div>}
        {r.paylasimlar.map((p, i) => <div key={i} style={{ fontSize: 13.5, lineHeight: 1.5, color: T.textSecondary, paddingTop: 8 }}><Kalin>{p.saat} {p.tur}</Kalin>{p.hesap && ` @${p.hesap}`}: {say(p.izlenme)} izlenme, {say(p.begeni)} beğeni, {say(p.yorum)} yorum, {say(p.kaydetme)} kaydetme, {say(p.gonderme)} gönderme{p.aciklama && <div style={{ color: T.textMuted }}>{p.aciklama}</div>}{guvenli(p.baglanti) && <a href={p.baglanti} target="_blank" rel="noopener noreferrer" style={{ color: T.amberText, fontWeight: 700 }}>Instagram'da aç</a>}</div>)}
        {r.hatalar.map((h, i) => <div key={i} style={{ fontSize: 13, color: T.redText, paddingTop: 6 }}>{h}</div>)}
      </Acilir>)}
      {sessiz.length > 0 && <Satir><Kalin>Dün paylaşım yapılmayanlar:</Kalin> {sessiz.map(r => r.musteri).join(", ")}</Satir>}
      {bagsiz.length > 0 && <Satir><Kalin>Instagram'ı panele bağlı olmayanlar:</Kalin> {bagsiz.map(r => r.musteri).join(", ")}</Satir>}
    </Bolum>
    <Bolum baslik="Anlaşma adetleri">
      <div style={{ fontSize: 13, color: T.textMuted, marginBottom: 8 }}>Instagram'dan elle yapılan paylaşımlar da sayılır. Elle yapılan hikâyeler görünmediği için sayılamaz.</div>
      {v.durumlar.length ? v.durumlar.map(d => <Satir key={d.musteri}><Kalin>{d.musteri}</Kalin> (döneme {d.kalanGun} gün var): {d.kalemler.map(k => `${k.yapilan}/${k.anlasma} ${k.tur.toLocaleLowerCase("tr-TR")}`).join(", ")}</Satir>) : <Yok>Aylık adet girilmiş müşteri yok.</Yok>}
    </Bolum>
  </>;
}

const ONEM = { yuksek: ["Önemli", "redText"], orta: ["Orta", "amberText"], dusuk: ["Küçük", "textMuted"] };
function HesapSorunlari({ r }) {
  const v = r.veri, y = r.yorum, toplam = v.hesaplar.reduce((s, h) => s + (h.bulgular || []).length, 0), agir = v.hesaplar.reduce((s, h) => s + (h.bulgular || []).filter(b => b.onem === "yuksek").length, 0);
  return <Acilir baslik={v.musteri} cikti={{ baslik: `${v.musteri}: hesap sorunları`, dosya: `Hesap-Sorunlari-${v.musteri}` }} sag={!v.bagli ? "Instagram bağlı değil" : v.hesaplar.every(h => h.hata) ? "Okunamadı" : toplam ? <>{toplam} sorun{agir > 0 && <span style={{ color: T.redText, fontWeight: 700 }}>, {agir} önemli</span>}</> : "Sorun bulunmadı"}>
    {!v.bagli && <Yok>Bu müşterinin Instagram hesabı panele bağlanınca taranabilir.</Yok>}
    {y && <div style={{ background: T.bgInput, border: `1px solid ${T.border}`, borderRadius: 12, padding: "12px 14px", marginBottom: 12, fontSize: 13.5, lineHeight: 1.6, color: T.textSecondary }}>
      <div style={{ color: T.textPrimary, fontWeight: 700 }}>{y.ozet}</div>
      {[["İyi yönleri:", y.iyi], ["Neden izlenmiyor?", y.izlenme], ["Neden takipçi gelmiyor?", y.takipci]].map(([b, m]) => m && <div key={b} style={{ marginTop: 8 }}><Kalin>{b}</Kalin> {m}</div>)}
      {y.yapilacak?.length > 0 && <div style={{ marginTop: 8 }}><Kalin>Yapılacaklar</Kalin><ol style={{ margin: "4px 0 0", paddingLeft: 20 }}>{y.yapilacak.map((x, i) => <li key={i}>{x}</li>)}</ol></div>}
    </div>}
    {v.hesaplar.map((h, i) => <div key={i} style={{ marginBottom: 12 }}>
      {h.hesap && <div style={{ fontSize: 13.5, fontWeight: 800, color: T.textPrimary }}>@{h.hesap}</div>}
      {h.hata ? <div style={{ fontSize: 13, color: T.redText }}>Okunamadı: {h.hata}</div> : <>
        <div style={{ fontSize: 13, color: T.textSecondary, margin: "2px 0 6px" }}>{say(h.sayilar.takipci)} takipçi · 90 günde {h.sayilar.paylasim90} paylaşım · tipik izlenme {say(h.sayilar.normal)}{h.sayilar.turler.map(t => ` · ${t.tur} ${say(t.izlenme)}`).join("")}</div>
        {h.bulgular.map((b, k) => <Satir key={k}><Kalin renk={T[ONEM[b.onem][1]]}>{ONEM[b.onem][0]}: </Kalin><Kalin>{b.baslik}.</Kalin> {b.kanit}.<div>Yapılacak: {b.yap}</div></Satir>)}
        {h.iyi?.length > 0 && <Satir><Kalin>En çok izlenenler</Kalin>{h.iyi.slice(0, 3).map((p, k) => <div key={k}>{say(p.izlenme)} · {p.tur}, {gunAdi(p.gun, true)}: {guvenli(p.baglanti) ? <a href={p.baglanti} target="_blank" rel="noopener noreferrer" style={{ color: T.amberText }}>{p.aciklama.slice(0, 70) || "Paylaşımı aç"}</a> : p.aciklama.slice(0, 70)}</div>)}</Satir>}
      </>}
    </div>)}
  </Acilir>;
}

// Departman raporu: ekip yazar (tur = 'departman'). Yapı: { departman, calisan, baslik, ozet, bolumler: [{ baslik, maddeler: [{ metin, kaynak }] }], yapilacak: [], eksik: [] }
function DepartmanRaporu({ r }) {
  const v = r.veri;
  return <Acilir baslik={v.baslik} cikti={{ baslik: `${v.departman}: ${v.baslik}`, dosya: `${v.departman}-${r.gun}` }} sag={gunAdi(r.gun, true)}>
    <div style={{ fontSize: 13.5, lineHeight: 1.6, color: T.textSecondary }}>
      {v.calisan && <div style={{ fontSize: 12.5, color: T.textMuted }}>Hazırlayan: {v.calisan}</div>}
      {v.ozet && <div style={{ color: T.textPrimary, fontWeight: 700, margin: "4px 0 8px" }}>{v.ozet}</div>}
      {(v.bolumler || []).map((b, i) => <Acilir key={i} baslik={b.baslik} sag={`${b.maddeler.length} madde`}><ul style={{ margin: 0, paddingLeft: 20 }}>{b.maddeler.map((m, k) => <li key={k} style={{ marginBottom: 6, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.metin}{guvenli(m.kaynak) && <> <a href={m.kaynak} target="_blank" rel="noopener noreferrer" style={{ color: T.amberText }}>Kaynak</a></>}</li>)}</ul></Acilir>)}
      {[["Yapılacaklar", v.yapilacak], ["Eksik kalanlar", v.eksik]].map(([b, l]) => l?.length > 0 && <div key={b} style={{ marginTop: 10 }}><Kalin>{b}</Kalin><ul style={{ margin: "4px 0 0", paddingLeft: 20 }}>{l.map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}
    </div>
  </Acilir>;
}

export default function RaporlarPage() {
  const [departmanlar, setDepartmanlar] = useState(null);
  const [sekme, setSekme] = useState("gunluk");
  const [gunler, setGunler] = useState(null);
  const [gun, setGun] = useState("");
  const [rapor, setRapor] = useState(null);
  const [hesaplar, setHesaplar] = useState(null);
  const [hata, setHata] = useState("");
  const [mesaj, setMesaj] = useState("");
  const yukle = useCallback(async () => {
    const [g, h, d] = await Promise.all([
      supabase.from("ekip_raporlari").select("gun,guncellendi_at").eq("tur", "gunluk").order("gun", { ascending: false }).limit(60),
      supabase.from("ekip_raporlari").select("*").eq("tur", "hesap"),
      supabase.from("ekip_raporlari").select("anahtar,gun,veri").eq("tur", "departman").order("gun", { ascending: false }).limit(200),
    ]);
    const e = g.error || h.error || d.error;
    if (e) return setHata(e.message);
    setDepartmanlar(Object.entries(d.data.reduce((a, r) => { (a[r.veri.departman] = a[r.veri.departman] || []).push(r); return a; }, {})).sort(([a], [b]) => a.localeCompare(b, "tr")));
    setHata(""); setGunler(g.data); setGun(x => x && g.data.some(d => d.gun === x) ? x : g.data[0]?.gun || "");
    const agirlik = (r) => r.veri.hesaplar.reduce((s, x) => s + (x.bulgular || []).reduce((t, b) => t + ({ yuksek: 100, orta: 10, dusuk: 1 })[b.onem], 0), 0);
    setHesaplar(h.data.sort((a, b) => agirlik(b) - agirlik(a) || a.veri.musteri.localeCompare(b.veri.musteri, "tr")));
  }, []);
  useEffect(() => { yukle(); const b = () => { if (document.visibilityState === "visible") yukle(); }; document.addEventListener("visibilitychange", b); return () => document.removeEventListener("visibilitychange", b); }, [yukle]);
  const surum = gunler?.find(d => d.gun === gun)?.guncellendi_at;
  useEffect(() => {
    if (!gun) return;
    let iptal = false;
    supabase.from("ekip_raporlari").select("veri,guncellendi_at").eq("anahtar", `gunluk:${gun}`).maybeSingle().then(({ data, error }) => { if (iptal) return; if (error) setHata(error.message); else setRapor(data); });
    return () => { iptal = true; };
  }, [gun, surum]);
  const yenidenYap = async (is) => {
    const r = await panelFetch("/.netlify/functions/rapor-background", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ is }) }).catch(() => null);
    if (!r?.ok) return swalAlert("Başlatılamadı. Biraz sonra tekrar deneyin.");
    setMesaj(is === "hesap" ? "Hesaplar taranıyor, birkaç dakika sürer. Bitince liste yenilenir." : "Rapor yenileniyor, yarım dakika kadar sürer.");
    [20, 40, 90, 180, 300].forEach(s => setTimeout(yukle, s * 1000)); setTimeout(() => setMesaj(""), (is === "hesap" ? 300 : 40) * 1000);
  };
  const [cikti, setCikti] = useState(null);
  const [ayriSurer, setAyriSurer] = useState(false);
  const kutu = useRef(null), klasor = useRef(null);
  const [secili, setSecili] = useState(() => new Set());
  useEffect(() => { setSecili(new Set()); }, [sekme, gun]);
  const secimDegeri = { secili, degistir: (d) => setSecili(o => { const y = new Set(o); if (y.has(d)) y.delete(d); else y.add(d); return y; }) };
  const kutucuklar = () => kutu.current ? [...kutu.current.querySelectorAll("input[data-sec]")].map(e => e.dataset.sec) : [];
  const hepsiSecili = () => { const k = kutucuklar(); return k.length > 0 && k.every(d => secili.has(d)); };
  // Her biri ayrı PDF: bir kez klasör seçilir, satırların hepsi o klasöre ayrı dosya olarak yazılır
  const ayriBaslat = async () => {
    if (ayriSurer) return;
    if (!secili.size) return swalAlert("Önce indirmek istediğiniz raporların yanındaki kutucukları işaretleyin.");
    klasor.current = null;
    setCikti("ayri");
  };
  const ayriYaz = async (parcalar) => {
    setAyriSurer(true);
    const kullanilan = new Set(); let biten = 0, hatali = 0;
    for (const p of parcalar) {
      let ad = p.dosya || "Rapor", n = 2; while (kullanilan.has(ad)) ad = `${p.dosya}-${n++}`; kullanilan.add(ad);
      setMesaj(`PDF'ler hazırlanıyor: ${biten + 1} / ${parcalar.length}`);
      try {
        const blob = await htmlToPdfBlob(p.html, "portrait");
        if (klasor.current) { const fh = await klasor.current.getFileHandle(ad + ".pdf", { create: true }); const w = await fh.createWritable(); await w.write(blob); await w.close(); }
        else { const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = ad + ".pdf"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); await new Promise(r => setTimeout(r, 400)); }
        biten++;
      } catch (e) { hatali++; }
    }
    setAyriSurer(false);
    setMesaj(`${biten} PDF ${klasor.current ? `"${klasor.current.name}" klasörüne kaydedildi` : "indirildi"}.${hatali ? ` ${hatali} tanesi oluşturulamadı.` : ""}`);
    setTimeout(() => setMesaj(""), 15000);
  };
  useEffect(() => {
    if (!cikti) return;
    const tur = cikti; setCikti(null);
    if (!kutu.current) return;
    if (tur === "ayri") {
      const parcalar = [...kutu.current.querySelectorAll("[data-cikti-dosya]")].filter(el => secili.has(el.dataset.ciktiDosya)).map(el => ({ html: raporBelgesi(el.innerHTML, el.dataset.ciktiBaslik, cikisZamani()), dosya: dosyaAdi(el.dataset.ciktiDosya) }));
      if (!parcalar.length) return swalAlert("Bu sekmede ayrı indirilecek rapor yok.");
      ayriYaz(parcalar); return;
    }
    const bugun = new Date().toLocaleDateString("sv-SE");
    const [baslik, dosya] = sekme === "gunluk" ? [`Günlük rapor: ${gun ? gunAdi(gun) : ""}`, `Gunluk-Rapor-${gun || bugun}`] : sekme === "hesap" ? ["Müşteri hesaplarındaki sorunlar", `Hesap-Sorunlari-${bugun}`] : ["Departman raporları", `Departman-Raporlari-${bugun}`];
    const html = raporBelgesi(kutu.current.innerHTML, baslik, `Çıktı alınma: ${new Date().toLocaleString("tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}`);
    if (tur === "pdf") downloadPdfFromHTML(html, dosya); else openPrintWindow(html);
  }, [cikti]); // eslint-disable-line react-hooks/exhaustive-deps
  const icerikVar = sekme === "gunluk" ? !!rapor : sekme === "hesap" ? hesaplar?.length > 0 : departmanlar?.length > 0;
  const saat = (z) => new Date(z).toLocaleString("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  return <div style={{ maxWidth: 960 }}>
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 16 }}>
      <div style={{ display: "flex", gap: 4, background: T.bgInput, borderRadius: 10, padding: 4 }}>
        {[["gunluk", "Günlük rapor"], ["hesap", "Hesap sorunları"], ["departman", "Departman raporları"]].map(([v, l]) => <button key={v} type="button" aria-pressed={sekme === v} onClick={() => setSekme(v)} style={{ padding: "9px 15px", borderRadius: 8, border: "none", background: sekme === v ? T.bgCard : "transparent", color: sekme === v ? T.textPrimary : T.textMuted, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}
      </div>
      {sekme === "gunluk" && gunler?.length > 0 && <div style={{ width: 230 }}><Select value={gun} onChange={e => setGun(e.target.value)}>{gunler.map(d => <option key={d.gun} value={d.gun}>{gunAdi(d.gun)}</option>)}</Select></div>}
      {sekme !== "departman" && <Btn onClick={() => yenidenYap(sekme)}>{sekme === "hesap" ? "Hesapları yeniden tara" : "Bugünün raporunu yenile"}</Btn>}
      <div style={{ display: "flex", gap: 8, marginLeft: "auto", alignItems: "center" }}>
        {icerikVar && <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: T.textSecondary, cursor: "pointer" }}><input type="checkbox" checked={hepsiSecili()} onChange={() => setSecili(hepsiSecili() ? new Set() : new Set(kutucuklar()))} style={{ width: 16, height: 16, accentColor: T.amber }} />Tümünü seç</label>}
        <Btn disabled={!icerikVar} onClick={() => icerikVar && setCikti("yazdir")} title="Açılır bölümlerin hepsi açık yazdırılır">Yazdır</Btn>
        <Btn disabled={!icerikVar} onClick={() => icerikVar && setCikti("pdf")} title="Sekmedeki her şey tek PDF dosyası olur">Tümü tek PDF</Btn>
        <Btn variant="primary" disabled={!secili.size || ayriSurer} onClick={ayriBaslat} title="İşaretlenen her rapor ayrı PDF dosyası olarak iner">{ayriSurer ? "Hazırlanıyor…" : `Seçilenleri indir (${secili.size})`}</Btn>
      </div>
    </div>
    {mesaj && <div role="status" style={{ fontSize: 13, color: T.amberText, marginBottom: 12 }}>{mesaj}</div>}
    {hata && <div style={{ fontSize: 13.5, color: T.redText, marginBottom: 12 }}>Raporlar yüklenemedi: {hata}</div>}
    <Secim.Provider value={secimDegeri}><HepsiAcik.Provider value={!!cikti}><div ref={kutu}>
    {sekme === "departman" ? departmanlar && (!departmanlar.length ? <Yok>Henüz departman raporu yok.</Yok> : departmanlar.map(([ad, l]) => <Bolum key={ad} baslik={ad}>{l.map(r => <DepartmanRaporu key={r.anahtar} r={r} />)}</Bolum>))
      : sekme === "gunluk" ? gunler && !gunler.length ? <Yok>Henüz rapor yok. Her sabah 09:00'da kendiliğinden hazırlanır.</Yok> : rapor ? <>
      <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 12 }}>Hazırlanma: {saat(rapor.guncellendi_at)}</div><Gunluk key={rapor.guncellendi_at} v={rapor.veri} /></> : !hata && <Yok>Yükleniyor…</Yok>
      : hesaplar && !hesaplar.length ? <Yok>Henüz tarama yapılmadı. "Hesapları yeniden tara" düğmesine basın.</Yok> : hesaplar ? <Bolum baslik="Müşteri hesaplarındaki sorunlar">
        <div style={{ fontSize: 13, color: T.textMuted, marginBottom: 8 }}>Son 90 günün Instagram sayılarından çıkarıldı, en sorunlu hesap üstte. Her pazartesi yenilenir. Reklam verilen paylaşımlar sayıları yükseltmiş olabilir.</div>
        {hesaplar.map(r => <HesapSorunlari key={r.anahtar} r={r} />)}
      </Bolum> : !hata && <Yok>Yükleniyor…</Yok>}
    </div></HepsiAcik.Provider></Secim.Provider>
  </div>;
}
