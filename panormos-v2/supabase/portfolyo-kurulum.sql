-- ============================================================
-- PANORMOS MEDYA — PORTFOLYO
-- Panel → Portfolyo'dan eklenen işler; yayındakiler panormosmedya.com/portfolyo sayfasında görünür.
-- Panormos projesinde (kmxhsyjtyukrxrzoowag) SQL Editor'de bir kez çalıştırılır; yeniden çalıştırmak zarar vermez.
-- ============================================================

-- 1) İşler: herkes yalnızca yayındakileri okur; yazma yetkisi yalnızca yöneticidedir (blog ile aynı kural)
create table if not exists public.portfolyo (
  id uuid primary key default gen_random_uuid(),
  baslik text not null,
  musteri text not null default '',
  kategori text not null default 'Reels & Video',
  aciklama text not null default '',
  baglanti text not null default '',
  medya jsonb not null default '[]'::jsonb,   -- [{ url, yol, tur: "resim" | "video" }], ilk dosya kapak
  kapak text,
  yayinda boolean not null default false,
  sira integer not null default 0,
  created_at timestamptz not null default now(),
  guncellenme timestamptz not null default now()
);
create index if not exists portfolyo_yayin_idx on public.portfolyo (yayinda, sira);

alter table public.portfolyo enable row level security;
grant select on public.portfolyo to anon, authenticated;
grant insert, update, delete on public.portfolyo to authenticated;

drop policy if exists "portfolyo_okuma" on public.portfolyo;
create policy "portfolyo_okuma" on public.portfolyo for select
  using (yayinda = true or public.panel_yoneticisi());
drop policy if exists "portfolyo_ekleme" on public.portfolyo;
create policy "portfolyo_ekleme" on public.portfolyo for insert to authenticated
  with check (public.panel_yoneticisi());
drop policy if exists "portfolyo_guncelleme" on public.portfolyo;
create policy "portfolyo_guncelleme" on public.portfolyo for update to authenticated
  using (public.panel_yoneticisi()) with check (public.panel_yoneticisi());
drop policy if exists "portfolyo_silme" on public.portfolyo;
create policy "portfolyo_silme" on public.portfolyo for delete to authenticated
  using (public.panel_yoneticisi());

-- 2) Görsel ve videolar: herkese açık depo (sitede gösterilir); yükleme ve silmeyi yalnızca yönetici yapar
insert into storage.buckets (id, name, public) values ('portfolyo', 'portfolyo', true)
  on conflict (id) do update set public = true;

drop policy if exists "portfolyo_dosya_ekleme" on storage.objects;
create policy "portfolyo_dosya_ekleme" on storage.objects for insert to authenticated
  with check (bucket_id = 'portfolyo' and public.panel_yoneticisi());
drop policy if exists "portfolyo_dosya_guncelleme" on storage.objects;
create policy "portfolyo_dosya_guncelleme" on storage.objects for update to authenticated
  using (bucket_id = 'portfolyo' and public.panel_yoneticisi());
drop policy if exists "portfolyo_dosya_silme" on storage.objects;
create policy "portfolyo_dosya_silme" on storage.objects for delete to authenticated
  using (bucket_id = 'portfolyo' and public.panel_yoneticisi());
