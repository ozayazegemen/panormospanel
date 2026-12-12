-- Notlar: müşterilerle ilgili notlar; çalışan(lar)a bırakılır, tarih-saat verilir, yapıldı diye işaretlenir.
-- Notu yalnızca yazan, seçilen çalışanlar ve yönetici görür. Supabase SQL Editor'de bir kez çalıştırın; tekrarı zararsızdır.

create table if not exists public.notlar (
  id uuid primary key default gen_random_uuid(),
  metin text not null check (length(trim(metin)) > 0),
  client_id uuid references public.clients(id) on delete set null,   -- ilgili müşteri (boş olabilir)
  atananlar uuid[] not null default '{}',                             -- notun bırakıldığı çalışanlar (boşsa yazanın kendi notu)
  zaman timestamptz,                                                  -- seçilen tarih ve saat (boş olabilir)
  yapildi boolean not null default false,
  yapildi_at timestamptz,
  yapan_id uuid,
  olusturan_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists notlar_durum on public.notlar (yapildi, zaman);

-- Giriş yapan kişinin çalışan numarası
create or replace function public.panel_calisan_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.staff where auth_id = auth.uid() and deleted_at is null limit 1;
$$;
revoke all on function public.panel_calisan_id() from public, anon;
grant execute on function public.panel_calisan_id() to authenticated;

-- Yazanı ve "yapıldı" bilgisini sunucu doldurur; not bırakılan kişi yalnızca yapıldı işaretini değiştirebilir
create or replace function public.notlar_koruma() returns trigger
language plpgsql set search_path = public as $$
declare ben uuid := public.panel_calisan_id();
begin
  if tg_op = 'INSERT' then
    new.olusturan_id := ben;
  else
    new.olusturan_id := old.olusturan_id;
    new.created_at := old.created_at;
    if old.olusturan_id is distinct from ben and not public.panel_yoneticisi() then
      new.metin := old.metin; new.client_id := old.client_id; new.atananlar := old.atananlar; new.zaman := old.zaman;
    end if;
  end if;
  if new.yapildi and (tg_op = 'INSERT' or not old.yapildi) then
    new.yapildi_at := now(); new.yapan_id := ben;
  elsif not new.yapildi then
    new.yapildi_at := null; new.yapan_id := null;
  else
    new.yapildi_at := old.yapildi_at; new.yapan_id := old.yapan_id;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists notlar_koruma on public.notlar;
create trigger notlar_koruma before insert or update on public.notlar for each row
  when (pg_trigger_depth() = 0) execute function public.notlar_koruma();

alter table public.notlar enable row level security;
revoke all on public.notlar from anon;
grant select, insert, update, delete on public.notlar to authenticated;
drop policy if exists notlar_okuma on public.notlar;
create policy notlar_okuma on public.notlar for select to authenticated
  using (public.panel_uyesi() and (olusturan_id = public.panel_calisan_id() or public.panel_calisan_id() = any(atananlar) or public.panel_yoneticisi()));
drop policy if exists notlar_ekleme on public.notlar;
create policy notlar_ekleme on public.notlar for insert to authenticated
  with check (public.panel_uyesi() and olusturan_id = public.panel_calisan_id());
drop policy if exists notlar_guncelleme on public.notlar;
create policy notlar_guncelleme on public.notlar for update to authenticated
  using (public.panel_uyesi() and (olusturan_id = public.panel_calisan_id() or public.panel_calisan_id() = any(atananlar) or public.panel_yoneticisi()))
  with check (public.panel_uyesi());
drop policy if exists notlar_silme on public.notlar;
create policy notlar_silme on public.notlar for delete to authenticated
  using (olusturan_id = public.panel_calisan_id() or public.panel_yoneticisi());
notify pgrst, 'reload schema';
