-- Basılı QR kodlar bozulmasın: kartvizit adresi (slug) değiştirilemez, kartvizit silinemez.
-- 11.12.2026'da canlı veritabanında çalıştırıldı. Tekrar çalıştırılabilir.
create or replace function kartvizit_qr_kilidi() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Kartvizit silinemez: basılı QR kod bozulur. Geçici kapatmak için "Yayında" işaretini kaldırın.';
  end if;
  if new.slug is distinct from old.slug then
    raise exception 'Kartvizit adresi değiştirilemez: basılı QR kod bozulur.';
  end if;
  return new;
end $$;
drop trigger if exists kartvizit_qr_kilidi on kartvizitler;
create trigger kartvizit_qr_kilidi before update or delete on kartvizitler
  for each row execute function kartvizit_qr_kilidi();
