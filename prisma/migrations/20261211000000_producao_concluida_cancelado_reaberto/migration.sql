-- Card cancelado e depois aprovado (revisão da Vercel no #170): o cancelado
-- fica em Concluído com "statusInterno" = 'encerrado' e sem
-- "producaoConcluidaEm". Ao ser reaberto direto para Para Postar ou Concluído,
-- o gatilho de 20261210000000 não gravava a data, porque a coluna de origem já
-- era de pós-produção, e a entrega ficava fora dos relatórios.
--
-- Agora sair de 'encerrado' para um status de pós-produção também conta como
-- conclusão da produção. O gatilho passa a olhar também "statusInterno", para
-- pegar a reabertura que não muda a coluna (encerrado → entregue_cliente, os
-- dois em Concluído).
--
-- Só troca a função e o gatilho; não mexe em dado.
-- Volta: scripts/volta/20261211000000_producao_concluida_cancelado_reaberto.sql.

CREATE OR REPLACE FUNCTION public.marcar_producao_concluida() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."statusVisivel" IN ('para_postar','finalizado') THEN
    IF NEW."producaoConcluidaEm" IS NULL
       AND NEW."statusInterno" <> 'encerrado'
       AND (OLD."statusVisivel" NOT IN ('para_postar','finalizado') OR OLD."statusInterno" = 'encerrado') THEN
      NEW."producaoConcluidaEm" := now() AT TIME ZONE 'UTC';
    END IF;
  ELSE
    NEW."producaoConcluidaEm" := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.marcar_producao_concluida() FROM PUBLIC, app_auth, app_user;

DROP TRIGGER "demandas_producao_concluida" ON "demandas";
CREATE TRIGGER "demandas_producao_concluida" BEFORE UPDATE OF "statusVisivel", "statusInterno" ON "demandas"
  FOR EACH ROW EXECUTE FUNCTION public.marcar_producao_concluida();
