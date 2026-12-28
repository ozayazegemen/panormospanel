-- Muhasebe > Müşteriler: ücret alınmadan çalışılan yerler ayrı listede (28.12.2026)
alter table public.clients add column if not exists ucretsiz boolean not null default false;
