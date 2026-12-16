-- Relatório de sexta, Contourline (16/12/2026): "Do Audiovisual, manda para mim.
-- Do Growth, manda para o Thalisson." Roda DEPOIS da migration
-- 20261216000000_resumo_semanal_destinatarios. Idempotente. Não liga o módulo.
-- Aplicar: psql "$DIRECT_URL" -1 -f scripts/dados/20261216_resumo_semanal_destinatarios_contourline.sql
-- Desfazer: delete from resumo_semanal_destinatarios where "organizacaoId"='cmqfalbho0000u5gs46ok6e72';
insert into resumo_semanal_destinatarios (id, "organizacaoId", area, "usuarioId", "criadoPorId")
values
  ('rsd_contourline_av_giovani', 'cmqfalbho0000u5gs46ok6e72', 'audiovisual', 'cmmngcn0n0000vd1v1rpwrihu', 'cmmngcn0n0000vd1v1rpwrihu'),
  ('rsd_contourline_gr_thalison', 'cmqfalbho0000u5gs46ok6e72', 'growth', 'cmn28j6zw000004js3te7x110', 'cmmngcn0n0000vd1v1rpwrihu')
on conflict ("organizacaoId", area, "usuarioId") do nothing;
