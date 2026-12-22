-- Muhasebe ve sözleşme bilgilerini yalnızca panel sahibi görür (22.12.2026).
-- Önce fiyat-yalnizca-sahip.sql çalışmış olmalı (panel_fiyat_sahibi işlevi). Bu dosya onu da içerir; bir kez çalıştırın.
-- Veri silinmez; yalnızca kimin okuyup yazabileceği değişir. Sunucu işlevleri (yedekleme, planlayıcı) etkilenmez.

-- 1) Panel sahibi işlevi ve müşteri ücretleri (client_finance) yalnızca sahibe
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

-- 2) Muhasebe tabloları: "yalnızca yönetici" kuralı "yalnızca sahip" olur
do $$
declare t text;
begin
  foreach t in array array['accounting_entries','accounting_documents','bank_accounts','bank_transactions','client_invoices','client_payments',
    'company_expenses','company_incomes','fin_cariler','fin_kalemler','fin_gider_faturalari','fin_odeme_plani','fin_tekrarlanan','fin_transferler','fin_borclandirma',
    'sozlesmeler','invoices'] loop
    execute format('drop policy if exists yalniz_yonetici on public.%I', t);
    execute format('drop policy if exists panel_uyeleri on public.%I', t);
    execute format('drop policy if exists "Adminler yönetebilir" on public.%I', t);
    execute format('drop policy if exists "Giriş yapanlar okuyabilir" on public.%I', t);
    execute format('drop policy if exists yalniz_sahip on public.%I', t);
    execute format('create policy yalniz_sahip on public.%I for all to authenticated using (public.panel_fiyat_sahibi()) with check (public.panel_fiyat_sahibi())', t);
  end loop;
end $$;

-- 3) Çalışan maaşları (panel_settings içindeki staff_salaries) yalnızca sahibe
drop policy if exists maas_yalniz_sahip on public.panel_settings;
create policy maas_yalniz_sahip on public.panel_settings as restrictive for all to authenticated
  using (key <> 'staff_salaries' or public.panel_fiyat_sahibi())
  with check (key <> 'staff_salaries' or public.panel_fiyat_sahibi());

-- Denetim: sahip olarak yalnızca bir kişi görünmeli
select name, is_admin, perm_finance, (id = (select id from public.staff where auth_id = auth.uid())) as ben from public.staff where deleted_at is null order by is_admin desc, name;
