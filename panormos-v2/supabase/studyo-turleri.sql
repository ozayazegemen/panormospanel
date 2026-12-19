-- Tasarım Stüdyosu: afiş, video ve tasarım ayrı ayrı istenir. Yalnızca iki sütun ekler, var olan kayıt değişmez.
alter table public.afis_istekleri add column if not exists is_turu text not null default 'afis';
alter table public.afis_istekleri drop constraint if exists afis_istekleri_is_turu_check;
alter table public.afis_istekleri add constraint afis_istekleri_is_turu_check check (is_turu in ('afis','video','tasarim'));
alter table public.afis_istekleri add column if not exists detay jsonb not null default '{}'; -- bicim, sahne, gun, saat, telefon, mekan, sure, adet, muzik, klasor
notify pgrst, 'reload schema';
select column_name, data_type from information_schema.columns where table_name = 'afis_istekleri' and column_name in ('is_turu','detay');
