-- VOLTA da migration 20261216000000_resumo_semanal_destinatarios.
--
-- Apaga a lista de quem recebe o relatório de sexta. Rode depois de tirar do ar
-- o código que lê a tabela (src/lib/resumo-semana-envio.ts e a rota
-- /api/resumo-semana/destinatarios). O módulo "resumo" é linha em
-- modulo_organizacao e não precisa de volta: sem o código, ninguém o lê.
--
-- Escrita em produção: roda só com o sim do Giovani, numa transação única
-- (`psql -1`). Não mexe em _prisma_migrations.

DROP TABLE IF EXISTS "resumo_semanal_destinatarios";
