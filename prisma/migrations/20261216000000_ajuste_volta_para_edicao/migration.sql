-- Ajuste pedido volta para a Edição (Giovani, 16/12/2026).
--
-- `ajuste_solicitado` passou a morar na coluna Edição (STATUS_PARA_COLUNA em
-- src/lib/status.ts). O código novo já grava assim; esta migration só leva os
-- cards que pediram ajuste ANTES dela, e que ficaram parados em Aprovação.
-- Em 16/12/2026 era um card (SELECT em produção).
--
-- Só dados, sem mudar estrutura: roda antes ou depois do deploy, tanto faz.
-- O gatilho demandas_producao_concluida trata aprovacao → edicao como "ainda em
-- produção" dos dois lados, então "producaoConcluidaEm" não muda.
-- Volta: scripts/volta/20261216000000_ajuste_volta_para_edicao.sql
UPDATE "demandas"
SET "statusVisivel" = 'edicao'
WHERE "statusInterno" = 'ajuste_solicitado'
  AND "statusVisivel" = 'aprovacao';
