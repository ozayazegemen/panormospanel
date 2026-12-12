import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { T } from "./theme";
import { Btn, Select, Textarea, Modal, ModalActions, FormField, swalAlert, swalConfirm } from "./App.jsx";

// Panel → Notlar: müşterilerle ilgili notlar. Not bir ya da birden çok çalışana bırakılır, tarih-saat verilir,
// yapıldı diye işaretlenir. Not yalnızca yazanın, seçilen çalışanların ve yöneticinin ekranında görünür (kural veritabanında:
// supabase/notlar-kurulum.sql). Çalışan seçilmezse not yazanın kendine notudur.

const ikiHane = (n) => String(n).padStart(2, "0");
const girisDegeri = (iso) => { if (!iso) return ""; const d = new Date(iso); return `${d.getFullYear()}-${ikiHane(d.getMonth() + 1)}-${ikiHane(d.getDate())}T${ikiHane(d.getHours())}:${ikiHane(d.getMinutes())}`; };
const gunFarki = (d) => { const n = new Date(); return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 86400000); };
export const zamanYaz = (iso) => {
  if (!iso) return "";
  const d = new Date(iso), f = gunFarki(d), saat = `${ikiHane(d.getHours())}:${ikiHane(d.getMinutes())}`;
  if (f === 0) return `Bugün ${saat}`; if (f === 1) return `Yarın ${saat}`; if (f === -1) return `Dün ${saat}`;
  return `${d.toLocaleDateString("tr-TR", { day: "numeric", month: "long", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) })} ${saat}`;
};
const gectiMi = (n) => !n.yapildi && n.zaman && new Date(n.zaman).getTime() <= Date.now();
export const notBanaMi = (n, id) => (n.atananlar || []).includes(id) || (!(n.atananlar || []).length && n.olusturan_id === id);
// Önce zamanı en yakın olan; zamansız notlar sonda, yeni yazılan üstte
const sirala = (l) => [...l].sort((a, b) => a.zaman && b.zaman ? new Date(a.zaman) - new Date(b.zaman) : a.zaman ? -1 : b.zaman ? 1 : new Date(b.created_at) - new Date(a.created_at));

// Notları yükler; açık panelde dakikada bir ve sekmeye dönünce yenilenir (başkasının bıraktığı not kendiliğinden görünsün)
export function useNotlar(currentStaff) {
  const [notlar, setNotlar] = useState(null);
  const [notHata, setNotHata] = useState("");
  const yenile = useCallback(async () => {
    if (!currentStaff?.id) return;
    const [acik, biten] = await Promise.all([
      supabase.from("notlar").select("*").eq("yapildi", false).order("created_at", { ascending: false }),
      supabase.from("notlar").select("*").eq("yapildi", true).order("yapildi_at", { ascending: false }).limit(200),
    ]);
    const h = acik.error || biten.error;
    if (h) { setNotHata(h.message); return; }
    setNotHata(""); setNotlar([...(acik.data || []), ...(biten.data || [])]);
  }, [currentStaff?.id]);
  useEffect(() => {
    yenile();
    const bak = () => { if (document.visibilityState === "visible") yenile(); };
    document.addEventListener("visibilitychange", bak);
    const t = setInterval(bak, 60000);
    return () => { document.removeEventListener("visibilitychange", bak); clearInterval(t); };
  }, [yenile]);
  const banaAcik = sirala((notlar || []).filter(n => !n.yapildi && notBanaMi(n, currentStaff?.id)));
  // Ana sayfa ve menüdeki sayı: günü gelen (bugün ya da geçmiş) ve tarihsiz notlar; ileri tarihli not o gün gelince çıkar
  const bugunluk = banaAcik.filter(n => !n.zaman || gunFarki(new Date(n.zaman)) <= 0);
  return { notlar, notHata, yenile, banaAcik, bugunluk };
}

async function yapildiDegistir(n, yenile) {
  const { data, error } = await supabase.from("notlar").update({ yapildi: !n.yapildi }).eq("id", n.id).select("id");
  if (error || !data?.length) swalAlert("Not güncellenemedi" + (error ? ": " + error.message : "; silinmiş olabilir."));
  await yenile();
}

function NotSatiri({ n, clients, staff, currentStaff, perms, yenile, onDuzenle }) {
  const [mesgul, setMesgul] = useState(false);
  const ad = (id) => id === currentStaff.id ? "Ben" : staff.find(s => s.id === id)?.name || "Ayrılan çalışan";
  const musteri = clients.find(c => c.id === n.client_id);
  const gecti = gectiMi(n), benim = n.olusturan_id === currentStaff.id || perms?.isAdmin;
  const kime = (n.atananlar || []).filter(id => id !== n.olusturan_id || n.atananlar.length > 1);
  const sil = async () => {
    if (!await swalConfirm("Bu not silinsin mi? Geri alınamaz.")) return;
    const { error } = await supabase.from("notlar").delete().eq("id", n.id);
    if (error) swalAlert("Not silinemedi: " + error.message);
    yenile();
  };
  return <div style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "13px 14px", borderRadius: 13, background: T.bgInput, border: `1px solid ${gecti ? T.red + "88" : T.border}`, marginBottom: 8 }}>
    <button type="button" role="checkbox" aria-checked={n.yapildi} aria-label={n.yapildi ? "Yapılmadı olarak işaretle" : "Yapıldı olarak işaretle"} title={n.yapildi ? "Geri al" : "Yapıldı"} disabled={mesgul}
      onClick={async () => { setMesgul(true); await yapildiDegistir(n, yenile); setMesgul(false); }}
      style={{ width: 26, height: 26, borderRadius: 8, flexShrink: 0, cursor: "pointer", border: `2px solid ${n.yapildi ? T.green : T.borderLight}`, background: n.yapildi ? T.green : "transparent", color: "#fff", fontSize: 14, fontWeight: 800, lineHeight: 1, opacity: mesgul ? .5 : 1, padding: 0 }}>{n.yapildi ? "✓" : ""}</button>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 13.5, lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: n.yapildi ? T.textMuted : T.textPrimary, textDecoration: n.yapildi ? "line-through" : "none" }}>{n.metin}</div>
      <div style={{ display: "flex", gap: "5px 12px", flexWrap: "wrap", marginTop: 7, fontSize: 11.5, color: T.textMuted }}>
        {musteri && <span style={{ color: T.textSecondary, fontWeight: 700 }}>🏢 {musteri.name}</span>}
        {n.zaman && <span style={{ color: gecti ? T.redText : T.textSecondary, fontWeight: gecti ? 700 : 500 }}>🕒 {zamanYaz(n.zaman)}{gecti ? " · zamanı geldi" : ""}</span>}
        {kime.length > 0 && <span>👤 {kime.map(ad).join(", ")}</span>}
        {n.olusturan_id !== currentStaff.id && <span>Yazan: {ad(n.olusturan_id)}</span>}
        {n.yapildi && n.yapildi_at && <span style={{ color: T.greenText }}>✓ {ad(n.yapan_id)} · {zamanYaz(n.yapildi_at)}</span>}
      </div>
    </div>
    {benim && onDuzenle && <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
      <Btn onClick={() => onDuzenle(n)} style={{ fontSize: 11, padding: "5px 9px" }}>Düzenle</Btn>
      <Btn onClick={sil} style={{ fontSize: 11, padding: "5px 9px", color: T.redText }}>Sil</Btn>
    </div>}
  </div>;
}

function NotFormu({ ilk, clients, staff, currentStaff, yenile, onKapat }) {
  const [f, setF] = useState({ metin: ilk.metin || "", client_id: ilk.client_id || "", atananlar: ilk.atananlar || [], zaman: girisDegeri(ilk.zaman) });
  const [mesgul, setMesgul] = useState(false);
  const degis = (id) => setF(x => ({ ...x, atananlar: x.atananlar.includes(id) ? x.atananlar.filter(a => a !== id) : [...x.atananlar, id] }));
  const kaydet = async () => {
    if (mesgul) return;
    if (!f.metin.trim()) return swalAlert("Lütfen notu yazın");
    setMesgul(true);
    const satir = { metin: f.metin.trim(), client_id: f.client_id || null, atananlar: f.atananlar, zaman: f.zaman ? new Date(f.zaman).toISOString() : null };
    const { error } = ilk.id ? await supabase.from("notlar").update(satir).eq("id", ilk.id) : await supabase.from("notlar").insert({ ...satir, olusturan_id: currentStaff.id });
    setMesgul(false);
    if (error) return swalAlert("Not kaydedilemedi: " + error.message);
    await yenile(); onKapat();
  };
  const kisiler = [...staff].sort((a, b) => (b.id === currentStaff.id) - (a.id === currentStaff.id));
  return <Modal title={ilk.id ? "Notu düzenle" : "Yeni not"} onClose={onKapat} width={540}>
    <FormField label="Not"><Textarea minHeight={110} value={f.metin} onChange={e => setF(x => ({ ...x, metin: e.target.value }))} placeholder="Örn. Yeni menü fotoğraflarını iste" /></FormField>
    <FormField label="Müşteri"><Select value={f.client_id} onChange={e => setF(x => ({ ...x, client_id: e.target.value }))}>
      <option value="">Müşteri seçilmedi</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
    </Select></FormField>
    <FormField label="Kime">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{kisiler.map(s => { const sec = f.atananlar.includes(s.id); return <button key={s.id} type="button" aria-pressed={sec} onClick={() => degis(s.id)}
        style={{ fontSize: 12.5, fontWeight: 700, padding: "8px 13px", borderRadius: 11, cursor: "pointer", border: `1.5px solid ${sec ? T.amber : T.border}`, background: sec ? T.amberDim : "transparent", color: sec ? T.amberText : T.textSecondary }}>{sec ? "✓ " : ""}{s.id === currentStaff.id ? "Ben" : s.name}</button>; })}</div>
      <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 7 }}>Birden çok kişi seçebilirsiniz; not, seçtiğiniz gün onların ana sayfasında görünür (tarih yoksa hemen). Kimse seçilmezse not size kalır.</div>
    </FormField>
    <FormField label="Tarih ve saat">
      <div style={{ display: "flex", gap: 8 }}>
        <input type="datetime-local" aria-label="Tarih ve saat" value={f.zaman} onChange={e => setF(x => ({ ...x, zaman: e.target.value }))} style={{ flex: 1, minWidth: 0, background: T.bgInput, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px 12px", fontSize: 13.5, color: T.textPrimary, outline: "none", colorScheme: T.bg === "#0E0E14" ? "dark" : "light" }} />
        {f.zaman && <Btn onClick={() => setF(x => ({ ...x, zaman: "" }))}>Temizle</Btn>}
      </div>
    </FormField>
    <ModalActions onClose={onKapat} onSave={kaydet} saveLabel={mesgul ? "Kaydediliyor…" : "Kaydet"} />
  </Modal>;
}

// Ana sayfadaki kutu: günü gelmiş, henüz yapılmamış notlarım
export function BanaNotlar({ notBilgi, clients, staff, currentStaff, perms, setPage }) {
  const { bugunluk, yenile } = notBilgi;
  if (!bugunluk.length) return null;
  return <div style={{ background: T.bgCard, border: `1.5px solid ${T.cardBorder}`, borderLeft: `6px solid ${T.amber}`, borderRadius: 18, padding: "18px 18px 12px", marginBottom: 18, boxShadow: T.shadow }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 12 }}>
      <div style={{ fontSize: 14, fontWeight: 800, color: T.textPrimary }}>📝 Yapılacak notların ({bugunluk.length})</div>
      <Btn onClick={() => setPage("notlar")} style={{ fontSize: 12 }}>Tüm notlar</Btn>
    </div>
    {bugunluk.slice(0, 5).map(n => <NotSatiri key={n.id} n={n} {...{ clients, staff, currentStaff, perms, yenile }} />)}
    {bugunluk.length > 5 && <div style={{ fontSize: 12, color: T.textMuted, padding: "2px 4px 8px" }}>{bugunluk.length - 5} not daha var.</div>}
  </div>;
}

const gunAnahtari = (d) => `${d.getFullYear()}-${ikiHane(d.getMonth() + 1)}-${ikiHane(d.getDate())}`;
const gunden = (k) => { const [y, a, g] = k.split("-").map(Number); return new Date(y, a - 1, g); };
const gunEkle = (k, n) => { const d = gunden(k); d.setDate(d.getDate() + n); return gunAnahtari(d); };
// Seçili günde yeni not: bugünse bir sonraki tam saat, başka günse 09:00
const gunVarsayilanSaat = (k) => { const n = new Date(), d = gunden(k); d.setHours(k === gunAnahtari(n) ? Math.min(23, n.getHours() + 1) : 9, 0, 0, 0); return d.toISOString(); };

// Haftanın günleri: güne basınca o günün notları görünür; sayı o günkü yapılacak notları gösterir
function GunSecici({ gun, setGun, notlar }) {
  const bugun = gunAnahtari(new Date());
  const [hafta, setHafta] = useState(() => gunEkle(bugun, -((new Date().getDay() + 6) % 7)));
  const haftayaGit = (k) => setHafta(gunEkle(k, -((gunden(k).getDay() + 6) % 7)));
  const gunler = Array.from({ length: 7 }, (_, i) => gunEkle(hafta, i));
  const say = {};
  notlar.forEach(n => { if (!n.zaman) return; const k = gunAnahtari(new Date(n.zaman)); const x = say[k] ||= { acik: 0, biten: 0 }; if (n.yapildi) x.biten++; else x.acik++; });
  const ok = { width: 34, flexShrink: 0, borderRadius: 10, border: `1px solid ${T.border}`, background: "transparent", color: T.textSecondary, cursor: "pointer", fontSize: 17 };
  return <div style={{ background: T.bgCard, border: `1.5px solid ${T.cardBorder}`, borderRadius: 16, padding: 14, marginBottom: 16 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
      <div style={{ fontSize: 13.5, fontWeight: 800, color: T.textPrimary, flex: 1, minWidth: 150 }}>{gunden(gunler[0]).toLocaleDateString("tr-TR", { day: "numeric", month: "long" })} – {gunden(gunler[6]).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" })}</div>
      <input type="date" aria-label="Gün seç" value={gun} onChange={e => { const k = e.target.value; setGun(k); if (k) haftayaGit(k); }} style={{ background: T.bgInput, border: `1px solid ${T.border}`, borderRadius: 9, padding: "6px 9px", fontSize: 12.5, color: T.textPrimary, outline: "none", colorScheme: T.bg === "#0E0E14" ? "dark" : "light" }} />
      <Btn onClick={() => { setGun(bugun); haftayaGit(bugun); }} style={{ fontSize: 12 }}>Bugün</Btn>
      <Btn variant={gun ? "ghost" : "primary"} onClick={() => setGun("")} style={{ fontSize: 12 }}>Tüm günler</Btn>
    </div>
    <div style={{ display: "flex", gap: 6 }}>
      <button type="button" aria-label="Önceki hafta" onClick={() => setHafta(gunEkle(hafta, -7))} style={ok}>‹</button>
      <div style={{ flex: 1, minWidth: 0, display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 5 }}>
        {gunler.map(k => { const d = gunden(k), sec = k === gun, x = say[k]; return <button key={k} type="button" aria-pressed={sec} aria-label={`${d.toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" })}${x ? `, ${x.acik} yapılacak, ${x.biten} yapıldı` : ""}`} onClick={() => setGun(sec ? "" : k)}
          style={{ padding: "8px 2px 7px", borderRadius: 11, cursor: "pointer", border: `1.5px solid ${sec ? T.amber : k === bugun ? T.amber + "88" : T.border}`, background: sec ? T.amber : T.bgInput, color: sec ? "#fff" : T.textPrimary, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
          <span style={{ fontSize: 10.5, fontWeight: 600, opacity: .8 }}>{d.toLocaleDateString("tr-TR", { weekday: "short" })}</span>
          <span style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.2 }}>{d.getDate()}</span>
          <span style={{ fontSize: 10.5, fontWeight: 700, height: 14, color: sec ? "#fff" : x?.acik ? T.amberText : T.greenText }}>{x?.acik ? `${x.acik} not` : x?.biten ? "✓" : ""}</span>
        </button>; })}
      </div>
      <button type="button" aria-label="Sonraki hafta" onClick={() => setHafta(gunEkle(hafta, 7))} style={ok}>›</button>
    </div>
  </div>;
}

export default function NotlarPage({ notBilgi, clients, staff, currentStaff, perms }) {
  const { notlar, notHata, yenile } = notBilgi;
  const [durum, setDurum] = useState("acik");
  const [kisi, setKisi] = useState("");
  const [musteri, setMusteri] = useState("");
  const [gun, setGun] = useState("");   // seçili gün (YYYY-AA-GG); boşsa bütün günler
  const [form, setForm] = useState(null);
  const kisiMusteri = (notlar || []).filter(n => (!kisi || notBanaMi(n, kisi)) && (!musteri || n.client_id === musteri));
  const uyan = gun ? kisiMusteri.filter(n => n.zaman && gunAnahtari(new Date(n.zaman)) === gun) : kisiMusteri;
  const acik = sirala(uyan.filter(n => !n.yapildi)), biten = uyan.filter(n => n.yapildi);
  // Gün seçiliyken o günün bütün notları birlikte görünür: önce yapılacaklar, sonra yapılanlar
  const liste = gun ? [...acik, ...sirala(biten)] : durum === "acik" ? acik : biten;
  const gunAdi = gun && gunden(gun).toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" });
  const notluMusteriler = clients.filter(c => c.id === musteri || (notlar || []).some(n => n.client_id === c.id));
  return <div style={{ maxWidth: 900 }}>
    <GunSecici gun={gun} setGun={setGun} notlar={kisiMusteri} />
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 16 }}>
      {gun ? <div style={{ fontSize: 14, fontWeight: 800, color: T.textPrimary }}>{gunAdi} ({liste.length})</div> : <div style={{ display: "flex", gap: 4, background: T.bgInput, borderRadius: 10, padding: 4 }}>
        {[["acik", `Yapılacak (${acik.length})`], ["biten", `Yapıldı (${biten.length})`]].map(([v, l]) => <button key={v} type="button" onClick={() => setDurum(v)} style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: durum === v ? T.bgCard : "transparent", color: durum === v ? T.textPrimary : T.textMuted, fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}
      </div>}
      <div style={{ width: 170 }}><Select value={kisi} onChange={e => setKisi(e.target.value)}><option value="">Tüm çalışanlar</option>{staff.map(s => <option key={s.id} value={s.id}>{s.id === currentStaff.id ? "Ben" : s.name}</option>)}</Select></div>
      <div style={{ width: 190 }}><Select value={musteri} onChange={e => setMusteri(e.target.value)}><option value="">Tüm müşteriler</option>{notluMusteriler.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
      <div style={{ flex: 1 }} />
      <Btn variant="primary" onClick={() => setForm({ client_id: musteri, atananlar: kisi ? [kisi] : [], zaman: gun ? gunVarsayilanSaat(gun) : null })}>+ Yeni not</Btn>
    </div>
    {notHata && <div style={{ fontSize: 12.5, color: T.redText, marginBottom: 12 }}>Notlar yüklenemedi: {notHata}</div>}
    {notlar === null && !notHata ? <div style={{ fontSize: 13, color: T.textMuted }}>Yükleniyor…</div>
      : liste.length ? liste.map(n => <NotSatiri key={n.id} n={n} {...{ clients, staff, currentStaff, perms, yenile }} onDuzenle={setForm} />)
        : !notHata && <div style={{ textAlign: "center", padding: "44px 20px", border: `1.5px dashed ${T.borderLight}`, borderRadius: 16, color: T.textMuted, fontSize: 13 }}>{gun ? `${gunAdi} için not yok.` : durum === "acik" ? "Yapılacak not yok." : "Yapıldı diye işaretlenen not yok."}</div>}
    {form && <NotFormu ilk={form} {...{ clients, staff, currentStaff, yenile }} onKapat={() => setForm(null)} />}
  </div>;
}
