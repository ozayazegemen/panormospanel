// Müşterilerin Instagram gönderilerine gelen yorumlar ve Instagram mesajları (mesajlar yalnız okunur).
// İzinler: yorum için instagram_manage_comments; mesaj için instagram_manage_messages + pages_manage_metadata
// (müşterilerle olan yazışmalarda Meta ayrıca "gelişmiş erişim", yani uygulama incelemesi ister).
const { graph } = require("./planlayici.cjs");

const GUN = 30, EN_COK_GONDERI = 20;

// Son 30 günün gönderilerindeki yorumlar. Bir gönderinin yorumu okunamazsa diğerleri yine gelir.
async function yorumlar(hesap) {
  const { username } = await graph(`/${hesap.id}?fields=username`);
  const j = await graph(`/${hesap.id}/media?fields=id,caption,media_type,timestamp,permalink,thumbnail_url,media_url,comments_count&limit=50`);
  const sinir = Date.now() - GUN * 86400e3;
  const gonderiler = (j.data || []).filter(x => x.comments_count > 0 && new Date(x.timestamp).getTime() > sinir).slice(0, EN_COK_GONDERI);
  const liste = [], hatalar = new Set();
  for (let i = 0; i < gonderiler.length; i += 5) {
    await Promise.all(gonderiler.slice(i, i + 5).map(async (g) => {
      try {
        const y = await graph(`/${g.id}/comments?fields=id,text,timestamp,username,hidden,replies{id,text,timestamp,username}&limit=50`);
        for (const c of y.data || []) {
          if (c.username && c.username === username) continue; // işletmenin kendi yorumu
          const cevaplar = (c.replies?.data || []).map(r => ({ id: r.id, metin: r.text || "", kim: r.username || "", zaman: r.timestamp, bizim: r.username === username }));
          liste.push({ id: c.id, metin: c.text || "", kim: c.username || "", zaman: c.timestamp, gizli: !!c.hidden, cevaplar, cevaplandi: cevaplar.some(r => r.bizim),
            gonderi: { id: g.id, aciklama: String(g.caption || "").slice(0, 200), baglanti: g.permalink || null, resim: g.thumbnail_url || (g.media_type === "VIDEO" ? null : g.media_url) || null } });
        }
      } catch (e) { hatalar.add(String(e.message || e)); }
    }));
  }
  liste.sort((a, b) => new Date(b.zaman) - new Date(a.zaman));
  return { hesap: hesap.id, kullanici: username, yorumlar: liste, hatalar: [...hatalar] };
}

// Yoruma cevap yazar. Yorumun gerçekten bu hesabın gönderisinde olduğu sunucuda doğrulanır.
async function yorumCevapla(hesap, yorumId, metin) {
  const [{ username }, c] = await Promise.all([graph(`/${hesap.id}?fields=username`), graph(`/${yorumId}?fields=id,hidden,media{id}`)]);
  if (!c.media?.id) throw new Error("Yorumun gönderisi bulunamadı.");
  const m = await graph(`/${c.media.id}?fields=username`);
  if (!username || m.username !== username) throw new Error("Bu yorum seçilen müşterinin hesabına ait değil.");
  if (c.hidden) throw new Error("Gizlenmiş yoruma cevap yazılamaz.");
  return graph(`/${yorumId}/replies`, { method: "POST", govde: { message: metin } });
}

// Sayfa anahtarıyla okuma (mesajlar sistem kullanıcısı anahtarıyla değil, sayfanın kendi anahtarıyla okunur)
async function sayfaOku(yol, anahtar) {
  const ctrl = new AbortController(); const zaman = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch(`https://graph.facebook.com/v23.0${yol}`, { headers: { Authorization: `Bearer ${anahtar}` }, signal: ctrl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error?.message || `Instagram yanıtı: ${r.status}`);
    return j;
  } catch (e) { throw e.name === "AbortError" ? new Error("Instagram zamanında yanıt vermedi.") : e; }
  finally { clearTimeout(zaman); }
}

async function mesajlar(hesap) {
  const s = await graph(`/me/accounts?fields=id,access_token,instagram_business_account{id,username}&limit=200`);
  const sayfa = (s.data || []).find(x => String(x.instagram_business_account?.id) === hesap.id);
  if (!sayfa?.access_token) throw new Error("Bu hesabın Facebook sayfasına mesaj erişimi yok.");
  const biz = sayfa.instagram_business_account.username;
  const j = await sayfaOku(`/${sayfa.id}/conversations?platform=instagram&fields=id,updated_time,participants,messages.limit(15){id,created_time,from,message}&limit=20`, sayfa.access_token);
  const yazismalar = (j.data || []).map(k => {
    const l = (k.messages?.data || []).map(m => ({ id: m.id, zaman: m.created_time, metin: m.message || "", bizim: m.from?.username === biz })).reverse();
    return { id: k.id, zaman: k.updated_time, kim: (k.participants?.data || []).map(p => p.username).find(u => u && u !== biz) || "", mesajlar: l, bekliyor: l.length > 0 && !l[l.length - 1].bizim };
  });
  return { hesap: hesap.id, kullanici: biz, yazismalar };
}

module.exports = { yorumlar, yorumCevapla, mesajlar };
