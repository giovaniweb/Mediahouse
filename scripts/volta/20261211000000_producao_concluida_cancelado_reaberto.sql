-- Volta de 20261211000000_producao_concluida_cancelado_reaberto: devolve a
-- função e o gatilho de 20261210000000_producao_concluida. Não mexe em dado.
-- Rodar numa transação (`psql -1`). Não mexe em _prisma_migrations.

CREATE OR REPLACE FUNCTION public.marcar_producao_concluida() RETURNS trigger LANGUAGE plpgsql AS $$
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
REVOKE ALL ON FUNCTION public.marcar_producao_concluida() FROM PUBLIC, app_auth, app_user;

DROP TRIGGER "demandas_producao_concluida" ON "demandas";
CREATE TRIGGER "demandas_producao_concluida" BEFORE UPDATE OF "statusVisivel" ON "demandas"
  FOR EACH ROW EXECUTE FUNCTION public.marcar_producao_concluida();


