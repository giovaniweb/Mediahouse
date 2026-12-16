-- VOLTA da migration 20261216000000_entregue_para_aprovacao.
--
-- Só rode depois de o código que lê "entregueParaAprovacaoEm" sair do ar: a
-- carga, a produtividade do videomaker e do editor e a rotina de prazos passam
-- a falhar sem a coluna.
--
-- O que se perde: a data em que quem produziu entregou a peça para aprovar.
-- As do preenchimento saem de novo do histórico se a migration for reaplicada;
-- as gravadas pelo gatilho depois dela, também (o histórico guarda a entrada em
-- "revisao_pendente"/"edicao_finalizada"). Para guardar antes:
--   SELECT id, codigo, "entregueParaAprovacaoEm" FROM demandas WHERE "entregueParaAprovacaoEm" IS NOT NULL;
--
-- Escrita em produção: roda só com o sim do Giovani, numa transação única
-- (`psql -1`). Não mexe em _prisma_migrations.

DROP TRIGGER IF EXISTS "demandas_entregue_para_aprovacao" ON "demandas";
DROP FUNCTION IF EXISTS public.marcar_entregue_para_aprovacao();
DROP INDEX IF EXISTS "demandas_organizacaoId_area_entregueParaAprovacaoEm_idx";
ALTER TABLE "demandas" DROP COLUMN IF EXISTS "entregueParaAprovacaoEm";
