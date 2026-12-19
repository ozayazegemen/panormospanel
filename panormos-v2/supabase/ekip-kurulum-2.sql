-- Günlük rapor + hesap taraması ve Afiş Stüdyosu. Supabase SQL Editor'de bir kez çalıştırın; tekrarı zararsızdır.

-- Raporlar: her sabah 09:00 günlük rapor ("gunluk:YYYY-AA-GG") ve müşteri hesap taraması ("hesap:<müşteri>").
-- Yalnızca sunucu yazar, yalnızca yönetici okur.
create table if not exists public.ekip_raporlari (
  anahtar text primary key,
  tur text not null check (tur in ('gunluk','hesap','departman')),
  gun date not null default current_date,
  client_id uuid references public.clients(id) on delete cascade,
  veri jsonb not null default '{}',
  yorum jsonb,                                    -- ekibin yazdığı yorum (hesap taramasında): sorunlar ve yapılacaklar
  guncellendi_at timestamptz not null default now()
);
alter table public.ekip_raporlari drop constraint if exists ekip_raporlari_tur_check;
alter table public.ekip_raporlari add constraint ekip_raporlari_tur_check check (tur in ('gunluk','hesap','departman'));
create index if not exists ekip_raporlari_tur on public.ekip_raporlari (tur, gun desc);
alter table public.ekip_raporlari enable row level security;
revoke all on public.ekip_raporlari from anon;
grant select on public.ekip_raporlari to authenticated;
drop policy if exists ekip_raporlari_okuma on public.ekip_raporlari;
create policy ekip_raporlari_okuma on public.ekip_raporlari for select to authenticated using (public.panel_yoneticisi());

-- Afiş Stüdyosu: örnek afiş (dosya ya da bağlantı) ve bizim görsellerle istenen tasarım
create table if not exists public.afis_istekleri (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete set null,
  baslik text not null check (length(trim(baslik)) > 0),
  tur text not null default 'hareketli' check (tur in ('hareketli','sabit')),
  olcu text not null default '1080x1920',
  yazilar text not null default '',               -- afişte geçecek yazılar
  aciklama text not null default '',              -- nasıl olsun
  ornek_linkler text[] not null default '{}',
  ornekler jsonb not null default '[]',           -- [{ yol, ad, tur }] örnek afişler
  gorseller jsonb not null default '[]',          -- [{ yol, ad, tur }] bizim görseller, logolar
  sonuclar jsonb not null default '[]',           -- [{ yol, ad, tur }] hazırlanan tasarımlar
  teslim date,
  durum text not null default 'bekliyor' check (durum in ('bekliyor','hazirlaniyor','onayda','revize','onaylandi','iptal')),
  revize text,
  olusturan_ad text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.afis_istekleri enable row level security;
revoke all on public.afis_istekleri from anon;
grant select, insert, update, delete on public.afis_istekleri to authenticated;
drop policy if exists panel_uyeleri on public.afis_istekleri;
create policy panel_uyeleri on public.afis_istekleri for all to authenticated
  using (public.panel_uyesi()) with check (public.panel_uyesi());
insert into storage.buckets (id, name, public) values ('afis', 'afis', false) on conflict (id) do nothing;
drop policy if exists afis_panel on storage.objects;
create policy afis_panel on storage.objects for all to authenticated
  using (bucket_id = 'afis' and public.panel_uyesi()) with check (bucket_id = 'afis' and public.panel_uyesi());
notify pgrst, 'reload schema';
select to_regclass('public.ekip_raporlari') as rapor, to_regclass('public.afis_istekleri') as afis;
