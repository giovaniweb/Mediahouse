-- VOLTA da migration 20261216000000_ajuste_volta_para_edicao.
--
-- Só faz sentido junto com a volta do código (STATUS_PARA_COLUNA com
-- ajuste_solicitado → "aprovacao" em src/lib/status.ts): com o código novo no
-- ar, o próximo ajuste pedido volta a cair em Edição.
--
-- Devolve para a coluna Aprovação TODOS os cards em ajuste que estão na Edição —
-- os que a migration moveu e os que o código novo gravou depois dela. Não há
-- como separar uns dos outros, e na regra antiga todos moravam em Aprovação.
-- Para conferir antes:
--   SELECT id, codigo FROM demandas WHERE "statusInterno" = 'ajuste_solicitado' AND "statusVisivel" = 'edicao';
--
-- Escrita em produção: roda só com o sim do Giovani, numa transação única
-- (`psql -1`). Não mexe em _prisma_migrations.
UPDATE "demandas"
SET "statusVisivel" = 'aprovacao'
WHERE "statusInterno" = 'ajuste_solicitado'
  AND "statusVisivel" = 'edicao';
