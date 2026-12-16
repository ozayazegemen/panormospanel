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
    // WhatsApp 300 pikselden büyük görseli önizlemenin üstüne kocaman koyar; çok küçük (120 px) kare gönderilince
    // yazının yanında küçük resim olarak çıkar. Supabase deposundaki fotoğraf bu boyutta kırpılıp küçültülür.
    const kaynak = k.foto || k.logo || "";
    const depo = `${SUPA}/storage/v1/object/public/`;
    const gorsel = kaynak.startsWith(depo) ? `${SUPA}/storage/v1/render/image/public/${kaynak.slice(depo.length)}?width=120&height=120&resize=cover&quality=85` : kaynak;
    const adres = `https://panormosmedya.com/k/${slug}`;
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
      gorsel && kaynak.startsWith(depo) && `<meta property="og:image:width" content="120" />`,
      gorsel && kaynak.startsWith(depo) && `<meta property="og:image:height" content="120" />`,
      `<meta name="twitter:card" content="summary" />`,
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
