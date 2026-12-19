-- Onay: yapay zekâ ekibinin departman departman hazırladığı işler. Yalnızca yönetici görür ve karar verir.
-- Supabase SQL Editor'de bir kez çalıştırın; tekrarı zararsızdır.
create table if not exists public.ekip_isleri (
  id uuid primary key default gen_random_uuid(),
  kod text unique not null,                       -- ekibin işi yeniden bulması için kısa ad
  departman text not null,
  calisan text,                                   -- işi yapan (yapay zekâ) çalışan
  baslik text not null check (length(trim(baslik)) > 0),
  ozet text,
  metin text,                                     -- onaylanacak metin
  acil text,
  bilgi jsonb not null default '{}',              -- soru, secenekler, coklu, alan, alanZorunlu, kopya, link, linkYazi, dugme
  sira int not null default 0,
  durum text not null default 'bekliyor' check (durum in ('bekliyor','onay','revize','iptal','bitti')),
  secim jsonb not null default '[]',
  cevap text,                                     -- yöneticinin notu / revize isteği
  sonuc text,                                     -- iş bitince ekibin yazdığı sonuç
  karar_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.ekip_isleri enable row level security;
revoke all on public.ekip_isleri from anon;
grant select, update on public.ekip_isleri to authenticated;
drop policy if exists ekip_isleri_okuma on public.ekip_isleri;
create policy ekip_isleri_okuma on public.ekip_isleri for select to authenticated using (public.panel_yoneticisi());
drop policy if exists ekip_isleri_karar on public.ekip_isleri;
create policy ekip_isleri_karar on public.ekip_isleri for update to authenticated using (public.panel_yoneticisi()) with check (public.panel_yoneticisi());
notify pgrst, 'reload schema';
