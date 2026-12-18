-- Entregue, aguardando aprovação (Giovani, 16/12/2026): "O videomaker fez e
-- colocou para aprovação. Muitas vezes a pessoa não vai lá e aprova, e isso
-- fica na carga do videomaker, como se ele não tivesse finalizado o processo."
--
-- 1) Coluna "entregueParaAprovacaoEm" em "demandas": quando quem produz
--    (videomaker, editor) entregou a peça para aprovar. A produtividade, a
--    carga e os prazos de quem produz contam por ela (src/lib/entrega-
--    executor.ts). "producaoConcluidaEm" (#170, aprovação do cliente) continua
--    como é: relatórios de prazo do departamento e cobrança de quem aprova.
-- 2) Gatilho pelo "statusInterno" (não pela coluna do quadro: o "ajuste
--    pedido" está mudando de coluna, e o status interno é o que diz de quem é
--    a vez):
--      • entrou em edição finalizada, revisão pendente ou em qualquer status
--        da aprovação para a frente → grava agora, se ainda vazia;
--      • voltou para a produção ou a edição (inclui "ajuste_solicitado") →
--        limpa: o trabalho reabriu, e a entrega seguinte grava a data nova.
--        O histórico guarda a anterior;
--      • impedimento → mantém (o impedimento não é entrega nem reabertura);
--      • cancelado (encerrado) sem aprovação do cliente → limpa, como no #170:
--        cancelamento não é entrega. Cancelado depois de aprovado → mantém.
--    Só no UPDATE: um card que já nasce entregue (importação) não ganha data
--    inventada.
-- 3) Preenchimento pelo histórico, para os cards que estão hoje em status de
--    entrega: a primeira entrada num status de entrega depois da última volta
--    à produção. Sem histórico, "producaoConcluidaEm" e, por fim,
--    "finalizadaEm" (exceto cancelados). Sem nenhuma, fica vazia — nenhuma
--    data é inventada.
--
-- Aditiva: o código no ar não lê a coluna. Vai ANTES do deploy (o código novo
-- falha ao ler a coluna sem ela).
--
-- Volta: scripts/volta/20261216000000_entregue_para_aprovacao.sql.

ALTER TABLE "demandas" ADD COLUMN "entregueParaAprovacaoEm" TIMESTAMP(3);

-- Preenchimento (antes do gatilho; ele só olha mudanças de status).
WITH ultima_volta AS (
  SELECT hs."demandaId", max(hs."createdAt") AS em
    FROM "historico_status" hs
   WHERE hs."statusNovo" IN (
     'pedido_criado','aguardando_aprovacao_interna','aguardando_triagem','urgencia_pendente_aprovacao',
     'urgencia_aprovada','planejamento','videomaker_notificado','videomaker_aceitou','videomaker_recusou',
     'captacao_agendada','captacao_realizada','brutos_enviados','editor_atribuido','fila_edicao','editando',
     'ajuste_solicitado')
   GROUP BY hs."demandaId"
), entrega AS (
  SELECT hs."demandaId", min(hs."createdAt") AS em
    FROM "historico_status" hs
    LEFT JOIN ultima_volta v ON v."demandaId" = hs."demandaId"
   WHERE hs."statusNovo" IN (
     'edicao_finalizada','revisao_pendente','aprovado','postagem_pendente','postado','entregue_cliente',
     'contagem_15_dias_iniciada','lembrete_15_dias_enviado','expirado')
     AND (v.em IS NULL OR hs."createdAt" > v.em)
   GROUP BY hs."demandaId"
), data AS (
  SELECT x.id,
         CASE
           WHEN x."statusInterno" = 'encerrado' THEN
             -- Cancelado: só vale se a produção foi aprovada (mesma regra do gatilho).
             CASE WHEN x."producaoConcluidaEm" IS NOT NULL THEN LEAST(e.em, x."producaoConcluidaEm") END
           -- LEAST ignora o nulo; a entrega não vem depois da aprovação.
           ELSE COALESCE(LEAST(e.em, x."producaoConcluidaEm"), CASE WHEN x."statusInterno" <> 'impedimento' THEN x."finalizadaEm" END)
         END AS em
    FROM "demandas" x
    LEFT JOIN entrega e ON e."demandaId" = x.id
   WHERE x."statusInterno" IN (
     'edicao_finalizada','revisao_pendente','aprovado','postagem_pendente','postado','entregue_cliente',
     'contagem_15_dias_iniciada','lembrete_15_dias_enviado','expirado','encerrado','impedimento')
)
UPDATE "demandas" d
   SET "entregueParaAprovacaoEm" = data.em
  FROM data
 WHERE data.id = d.id AND data.em IS NOT NULL;

CREATE FUNCTION public.marcar_entregue_para_aprovacao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."statusInterno" IN (
       'edicao_finalizada','revisao_pendente','aprovado','postagem_pendente','postado','entregue_cliente',
       'contagem_15_dias_iniciada','lembrete_15_dias_enviado','expirado') THEN
    IF NEW."entregueParaAprovacaoEm" IS NULL THEN
      NEW."entregueParaAprovacaoEm" := now() AT TIME ZONE 'UTC';
    END IF;
  ELSIF NEW."statusInterno" = 'encerrado' THEN
    -- Cancelado sem aprovação do cliente não é entrega (#170). Este gatilho
    -- roda antes do "demandas_producao_concluida" (ordem alfabética), que não
    -- mexe na data da aprovação ao encerrar.
    IF NEW."producaoConcluidaEm" IS NULL THEN
      NEW."entregueParaAprovacaoEm" := NULL;
    END IF;
  ELSIF NEW."statusInterno" <> 'impedimento' THEN
    NEW."entregueParaAprovacaoEm" := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "demandas_entregue_para_aprovacao" BEFORE UPDATE OF "statusInterno" ON "demandas"
  FOR EACH ROW EXECUTE FUNCTION public.marcar_entregue_para_aprovacao();
REVOKE ALL ON FUNCTION public.marcar_entregue_para_aprovacao() FROM PUBLIC, app_auth, app_user;

CREATE INDEX "demandas_organizacaoId_area_entregueParaAprovacaoEm_idx" ON "demandas"("organizacaoId", "area", "entregueParaAprovacaoEm");
