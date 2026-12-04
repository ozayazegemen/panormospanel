-- Dijital kartvizit: panormosmedya.com/k/<adres>
-- Basılı kartvizitteki QR kod bu adresi açar; içerik panelden (Kartvizit) değiştirilir, QR kod hiç değişmez.
-- Supabase SQL Editor'de bir kez çalıştırın. Tekrar çalıştırmak zarar vermez.

create table if not exists public.kartvizitler (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete set null,
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),   -- adres; kaydedildikten sonra değiştirilmez
  ad_soyad text not null default '',
  unvan text not null default '',
  firma text not null default '',
  telefon text not null default '',
  whatsapp text not null default '',
  eposta text not null default '',
  web text not null default '',
  instagram text not null default '',
  adres text not null default '',
  konum text not null default '',
  hakkinda text not null default '',
  foto text not null default '',
  logo text not null default '',
  kapak text not null default '',
  renk text not null default '#1F2A44',
  zemin text not null default 'acik' check (zemin in ('acik','koyu')),
  baglantilar jsonb not null default '[]'::jsonb,   -- [{ "baslik": "...", "adres": "..." }]
  isler jsonb not null default '[]'::jsonb,         -- [{ "baslik": "...", "gorsel": "...", "adres": "..." }]
  isler_baslik text not null default '',
  aktif boolean not null default true,
  okutma integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.kartvizitler enable row level security;
-- Yayındaki kartviziti herkes okur (QR okutan kişi giriş yapmaz)
drop policy if exists kartvizit_herkes_okur on public.kartvizitler;
create policy kartvizit_herkes_okur on public.kartvizitler for select to anon, authenticated using (aktif = true);
-- Panel çalışanları hepsini görür ve düzenler
drop policy if exists kartvizit_panel on public.kartvizitler;
create policy kartvizit_panel on public.kartvizitler for all to authenticated
  using (public.panel_uyesi()) with check (public.panel_uyesi());
grant select on public.kartvizitler to anon, authenticated;
grant insert, update, delete on public.kartvizitler to authenticated;

-- Adres kilidi: kaydedilmiş kartvizitin adresi değiştirilemez (basılmış QR kod bozulmasın)
create or replace function public.kartvizit_adres_kilidi() returns trigger language plpgsql as $$
begin
  if new.slug is distinct from old.slug then
    raise exception 'Kartvizit adresi değiştirilemez (basılmış QR kodlar bozulur).';
  end if;
  return new;
end $$;
drop trigger if exists kartvizit_adres_kilidi on public.kartvizitler;
create trigger kartvizit_adres_kilidi before update on public.kartvizitler
  for each row execute function public.kartvizit_adres_kilidi();

-- Okutma sayacı (sayfa açılınca çağrılır)
create or replace function public.kartvizit_okundu(p_slug text) returns void
language sql security definer set search_path = public as $$
  update public.kartvizitler set okutma = okutma + 1 where slug = p_slug and aktif = true;
$$;
revoke all on function public.kartvizit_okundu(text) from public;
grant execute on function public.kartvizit_okundu(text) to anon, authenticated;

-- Fotoğraf, logo ve görseller: herkese açık depo; yalnızca panel çalışanları yükler
insert into storage.buckets (id, name, public) values ('kartvizit', 'kartvizit', true)
  on conflict (id) do nothing;
drop policy if exists kartvizit_depo_yaz on storage.objects;
create policy kartvizit_depo_yaz on storage.objects for insert to authenticated
  with check (bucket_id = 'kartvizit' and public.panel_uyesi());
drop policy if exists kartvizit_depo_guncelle on storage.objects;
create policy kartvizit_depo_guncelle on storage.objects for update to authenticated
  using (bucket_id = 'kartvizit' and public.panel_uyesi());
drop policy if exists kartvizit_depo_sil on storage.objects;
create policy kartvizit_depo_sil on storage.objects for delete to authenticated
  using (bucket_id = 'kartvizit' and public.panel_uyesi());

select 'Kartvizit bölümü hazır' as sonuc;
