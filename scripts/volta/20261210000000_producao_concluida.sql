-- VOLTA da migration 20261210000000_producao_concluida.
--
-- Só rode depois de o código que lê "producaoConcluidaEm" sair do ar: os
-- relatórios, o dashboard, a produtividade e a rotina de prazos passam a falhar
-- sem a coluna.
--
-- O que se perde: a data em que a produção de cada card terminou (aprovação do
-- cliente). As do preenchimento saem de novo do histórico se a migration for
-- reaplicada; as gravadas pelo gatilho depois dela, também (o histórico guarda
-- a entrada em "aprovado"). Para guardar antes:
--   SELECT id, codigo, "producaoConcluidaEm" FROM demandas WHERE "producaoConcluidaEm" IS NOT NULL;
--
-- Escrita em produção: roda só com o sim do Giovani, numa transação única
-- (`psql -1`). Não mexe em _prisma_migrations.

DROP TRIGGER IF EXISTS "demandas_producao_concluida" ON "demandas";
DROP FUNCTION IF EXISTS public.marcar_producao_concluida();
DROP INDEX IF EXISTS "demandas_organizacaoId_area_producaoConcluidaEm_idx";
ALTER TABLE "demandas" DROP COLUMN IF EXISTS "producaoConcluidaEm";
