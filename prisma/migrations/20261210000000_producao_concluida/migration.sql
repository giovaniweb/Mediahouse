-- Aprovado pelo cliente = produção concluída (Giovani, 10/12/2026): "Quando o
-- cliente aprova o vídeo, ele já tem que sair da nossa responsabilidade. Aí
-- pode ficar ali para postar, o tanto que for, mas já deu como concluído."
--
-- 1) Coluna "producaoConcluidaEm" em "demandas": quando a produção do card
--    terminou. Relatórios, produtividade e prazos de produção contam a partir
--    dela (src/lib/metricas-*.ts). "finalizadaEm" continua sendo a data em que
--    o card chegou a Concluído (postado/entregue) — o acervo, a galeria e a
--    limpeza seguem nela.
-- 2) Gatilho que grava e limpa a coluna quando o "statusVisivel" muda, em
--    qualquer caminho (link do cliente, aprovação por dentro, quadro, WhatsApp,
--    gravações externas): são uns dez lugares que mudam o status direto, e a
--    regra num lugar só não deixa nenhum escapar.
--      • entrou em Para Postar ou Concluído vindo de uma coluna de produção →
--        grava agora (a aprovação);
--      • voltou para Entrada, Produção, Edição ou Aprovação (ajuste depois da
--        aprovação, card arrastado para trás) → limpa: a produção reabriu, e a
--        próxima aprovação grava a data nova. O histórico guarda a anterior;
--      • andou entre Para Postar e Concluído → mantém a data da aprovação;
--      • cancelado (encerrado) sem ter sido aprovado → fica vazio: cancelamento
--        não é entrega.
--    Só no UPDATE: um card que já nasce concluído (importação) não ganha data
--    inventada; quem cria pode informar a data.
-- 3) Preenchimento dos cards que já estão em Para Postar ou Concluído, pelo
--    histórico: a primeira entrada num status de pós-produção depois da
--    última volta para a produção. Sem histórico, usa "finalizadaEm" (exceto
--    cancelados). Sem nenhuma das duas, fica vazio — nenhuma data é inventada.
--
-- Aditiva: o código no ar não lê a coluna. A ordem entre esta migration e o
-- deploy não abre janela (sem a migration, o código novo falha ao ler a
-- coluna, então a migration vai antes).
--
-- Volta: scripts/volta/20261210000000_producao_concluida.sql.

ALTER TABLE "demandas" ADD COLUMN "producaoConcluidaEm" TIMESTAMP(3);

-- Preenchimento (antes do gatilho; ele só olha mudanças de status).
WITH ultima_volta AS (
  SELECT hs."demandaId", max(hs."createdAt") AS em
    FROM "historico_status" hs
   WHERE hs."statusNovo" IN (
     'pedido_criado','aguardando_aprovacao_interna','aguardando_triagem','urgencia_pendente_aprovacao',
     'urgencia_aprovada','planejamento','videomaker_notificado','videomaker_aceitou','videomaker_recusou',
     'captacao_agendada','captacao_realizada','brutos_enviados','editor_atribuido','fila_edicao','editando',
     'edicao_finalizada','revisao_pendente','ajuste_solicitado','impedimento')
   GROUP BY hs."demandaId"
), conclusao AS (
  SELECT hs."demandaId", min(hs."createdAt") AS em
    FROM "historico_status" hs
    LEFT JOIN ultima_volta v ON v."demandaId" = hs."demandaId"
   WHERE hs."statusNovo" IN (
     'aprovado','postagem_pendente','postado','entregue_cliente',
     'contagem_15_dias_iniciada','lembrete_15_dias_enviado','expirado')
     AND (v.em IS NULL OR hs."createdAt" > v.em)
   GROUP BY hs."demandaId"
)
, data AS (
  SELECT x.id, COALESCE(c.em, CASE WHEN x."statusInterno" <> 'encerrado' THEN x."finalizadaEm" END) AS em
    FROM "demandas" x
    LEFT JOIN conclusao c ON c."demandaId" = x.id
   WHERE x."statusVisivel" IN ('para_postar','finalizado')
)
UPDATE "demandas" d
   SET "producaoConcluidaEm" = data.em
  FROM data
 WHERE data.id = d.id AND data.em IS NOT NULL;

CREATE FUNCTION public.marcar_producao_concluida() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."statusVisivel" IN ('para_postar','finalizado') THEN
    IF OLD."statusVisivel" NOT IN ('para_postar','finalizado')
       AND NEW."producaoConcluidaEm" IS NULL
       AND NEW."statusInterno" <> 'encerrado' THEN
      NEW."producaoConcluidaEm" := now() AT TIME ZONE 'UTC';
    END IF;
  ELSE
    NEW."producaoConcluidaEm" := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "demandas_producao_concluida" BEFORE UPDATE OF "statusVisivel" ON "demandas"
  FOR EACH ROW EXECUTE FUNCTION public.marcar_producao_concluida();
REVOKE ALL ON FUNCTION public.marcar_producao_concluida() FROM PUBLIC, app_auth, app_user;

CREATE INDEX "demandas_organizacaoId_area_producaoConcluidaEm_idx" ON "demandas"("organizacaoId", "area", "producaoConcluidaEm");
