-- VOLTA da migration 20261201000000_tipos_demanda_growth.
--
-- Apaga os tipos próprios e as escolhas de esconder tipo de cada empresa. A
-- lista do campo Tipo volta a ser o catálogo fixo inteiro. Cards criados com
-- um tipo próprio mantêm a chave em demandas."tipoVideo" e passam a mostrá-la
-- com o "_" trocado por espaço (rotuloDoTipo). Rode depois de tirar do ar o
-- código que lê a tabela.
--
-- Escrita em produção: roda só com o sim do Giovani, numa transação única
-- (`psql -1`). Não mexe em _prisma_migrations.

DROP TABLE IF EXISTS "tipos_demanda_growth";
