-- Müşteri fiyatlarını (aylık ücret, müşteri faturaları) yalnızca panel sahibi görür.
-- Yönetici olan diğer kişiler ve "Müşteri Ücretleri" yetkisi verilmiş çalışanlar artık göremez; bu yetki panelden de kaldırıldı.
-- Supabase SQL Editor'de bir kez çalıştırın. Sahip bulunamazsa hiçbir şey değiştirmeden durur.
do $$
declare
  adet int;
  sahip uuid;
begin
  select count(*) into adet from public.staff where is_admin = true and deleted_at is null and name ilike 'egemen%';
  if adet <> 1 then
    raise exception 'Panel sahibi tek kayıt olarak bulunamadı (bulunan: %). Hiçbir şey değiştirilmedi.', adet;
  end if;
  select id into sahip from public.staff where is_admin = true and deleted_at is null and name ilike 'egemen%';

  execute format($f$
    create or replace function public.panel_fiyat_sahibi() returns boolean
    language sql stable security definer set search_path = public as $b$
      select exists (select 1 from public.staff where auth_id = auth.uid() and deleted_at is null and id = %L::uuid);
    $b$;
  $f$, sahip);

  -- Ücret tablolarının erişim kuralları bu işlevi kullanır; artık yalnızca sahibi geçirir
  execute $f$
    create or replace function public.panel_finans() returns boolean
    language sql stable security definer set search_path = public as $b$
      select public.panel_fiyat_sahibi();
    $b$;
  $f$;
end $$;

revoke all on function public.panel_fiyat_sahibi() from public, anon;
grant execute on function public.panel_fiyat_sahibi() to authenticated;
grant execute on function public.panel_finans() to authenticated;

update public.staff set perm_finance = false where perm_finance = true;

-- Denetim: yalnızca bir satır "sahip" görünmeli
select name, is_admin, perm_finance from public.staff where deleted_at is null order by is_admin desc, name;
