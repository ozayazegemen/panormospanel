// Kartvizit bağlantısı WhatsApp'ta (veya başka bir uygulamada) paylaşılınca önizlemede kişinin
// adı, unvanı ve fotoğrafı görünsün diye /k/<adres> sayfasının başlık etiketlerini kişiye göre doldurur.
// Sayfanın kendisi değişmez; bir sorun olursa sayfa olduğu gibi gönderilir.
const SUPA = "https://kmxhsyjtyukrxrzoowag.supabase.co";
const ANAHTAR = "sb_publishable_8FkJ2hortwsLn57lLZMEwQ_vS29JgwT";
const kac = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export default async (req, context) => {
  const yanit = await context.next();
  try {
    const url = new URL(req.url);
    const slug = decodeURIComponent(url.pathname.split("/")[2] || "").toLowerCase();
    if (!/^[a-z0-9-]{2,60}$/.test(slug)) return yanit;
    if (!(yanit.headers.get("content-type") || "").includes("text/html")) return yanit;
    const r = await fetch(`${SUPA}/rest/v1/kartvizitler?slug=eq.${slug}&aktif=eq.true&select=ad_soyad,unvan,firma,foto,logo,hakkinda`, { headers: { apikey: ANAHTAR } });
    const k = (await r.json())?.[0];
    if (!k) return yanit;
    const baslik = [k.ad_soyad, [k.unvan, k.firma].map(x => (x || "").trim()).filter(Boolean).join(" · ")].filter(Boolean).join(" — ");
    const aciklama = ((k.hakkinda || "").trim() || "Dijital kartvizit: telefon, WhatsApp, konum ve bağlantılar tek sayfada.");
    const kisa = aciklama.length > 200 ? aciklama.slice(0, 200).replace(/\s+\S*$/, "") + "…" : aciklama;
    // Paylaşım görseli: dijital kartvizit servislerindeki gibi 1200×630 hazır kart (kapak, küçük yuvarlak fotoğraf,
    // isim, unvan, firma). /kv-onizleme/<adres>.jpg varsa o kullanılır; yoksa fotoğrafın küçük hali gönderilir.
    const kaynak = k.foto || k.logo || "";
    const depo = `${SUPA}/storage/v1/object/public/`;
    let gorsel = kaynak.startsWith(depo) ? `${SUPA}/storage/v1/render/image/public/${kaynak.slice(depo.length)}?width=120&height=120&resize=cover&quality=85` : kaynak;
    let en = kaynak.startsWith(depo) ? 120 : 0, boy = en;
    const hazir = `${url.origin}/kv-onizleme/${slug}.jpg`;
    const hr = await fetch(hazir, { method: "HEAD" }).catch(() => null);
    if (hr && hr.ok && (hr.headers.get("content-type") || "").startsWith("image/")) { gorsel = `${hazir}?v=3`; en = 1200; boy = 630; }
    // Sorgu kısmı korunur: WhatsApp önizlemeyi og:url adresine göre hafızada tutar; ?3 gibi eklerle yenisi alınabilsin
    const adres = `https://panormosmedya.com/k/${slug}${url.search}`;
    let html = await yanit.text();
    html = html
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${kac(baslik)}</title>`)
      .replace(/<meta[^>]+(property|name)="(og:[a-z_:]+|twitter:[a-z_:]+|description)"[^>]*>\s*/gi, "");
    const etiketler = [
      `<meta name="description" content="${kac(kisa)}" />`,
      `<meta property="og:type" content="profile" />`,
      `<meta property="og:site_name" content="${kac(k.firma || "Dijital kartvizit")}" />`,
      `<meta property="og:url" content="${adres}" />`,
      `<meta property="og:title" content="${kac(baslik)}" />`,
      `<meta property="og:description" content="${kac(kisa)}" />`,
      `<meta property="og:locale" content="tr_TR" />`,
      gorsel && `<meta property="og:image" content="${kac(gorsel)}" />`,
      gorsel && en && `<meta property="og:image:width" content="${en}" />`,
      gorsel && boy && `<meta property="og:image:height" content="${boy}" />`,
      `<meta name="twitter:card" content="${en === 1200 ? "summary_large_image" : "summary"}" />`,
    ].filter(Boolean).join("\n    ");
    html = html.replace(/<\/head>/i, `    ${etiketler}\n  </head>`);
    const h = new Headers(yanit.headers);
    h.delete("content-length");
    return new Response(html, { status: yanit.status, headers: h });
  } catch {
    return yanit;
  }
};

export const config = { path: "/k/*" };
