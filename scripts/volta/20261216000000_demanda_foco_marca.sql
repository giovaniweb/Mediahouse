-- VOLTA da migration 20261216000000_demanda_foco_marca.
--
-- Tira das demandas o Equipamento | Institucional e a marca, e apaga as três
-- marcas que a migration cadastrou na Contourline (Innove, Cynosure, Indiba)
-- — só se nenhum produto tiver passado a usá-las. As demandas institucionais
-- perdem a marca e voltam a parecer de equipamento (sem equipamento). Rode
-- depois de tirar do ar o código que lê as colunas.
--
-- Escrita em produção: roda só com o sim do Giovani, numa transação única
-- (`psql -1`). Não mexe em _prisma_migrations.

ALTER TABLE "demandas" DROP CONSTRAINT IF EXISTS "demandas_marcaId_fkey";
DROP INDEX IF EXISTS "demandas_marcaId_idx";
ALTER TABLE "demandas" DROP COLUMN IF EXISTS "marcaId";
ALTER TABLE "demandas" DROP COLUMN IF EXISTS "foco";
DROP TYPE IF EXISTS "FocoDemanda";

DELETE FROM "fabricantes" f
WHERE f."id" IN (
  SELECT 'marca_' || md5('cmqfalbho0000u5gs46ok6e72' || ':' || m.nome)
  FROM (VALUES ('Innove'), ('Cynosure'), ('Indiba')) AS m(nome)
)
AND NOT EXISTS (SELECT 1 FROM "produtos" p WHERE p."fabricanteId" = f."id");
