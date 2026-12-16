-- VOLTA da migration 20261216000000_demanda_foco_marca.
--
-- Tira das demandas o Equipamento | Institucional e a marca, tira do equipamento
-- a marca e apaga a tabela de marcas (com as 7 da Contourline). As demandas institucionais perdem a
-- marca e voltam a parecer de equipamento (sem equipamento). Rode depois de
-- tirar do ar o código que lê as colunas.
--
-- Escrita em produção: roda só com o sim do Giovani, numa transação única
-- (`psql -1`). Não mexe em _prisma_migrations.

ALTER TABLE "demandas" DROP CONSTRAINT IF EXISTS "demandas_marcaId_fkey";
DROP INDEX IF EXISTS "demandas_marcaId_idx";
ALTER TABLE "demandas" DROP COLUMN IF EXISTS "marcaId";
ALTER TABLE "demandas" DROP COLUMN IF EXISTS "foco";
DROP TYPE IF EXISTS "FocoDemanda";
ALTER TABLE "produtos" DROP CONSTRAINT IF EXISTS "produtos_marcaId_fkey";
DROP INDEX IF EXISTS "produtos_marcaId_idx";
ALTER TABLE "produtos" DROP COLUMN IF EXISTS "marcaId";
DROP TABLE IF EXISTS "marcas";
