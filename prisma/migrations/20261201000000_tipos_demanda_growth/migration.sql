-- Tipos de demanda do Growth por empresa (01/12/2026).
--
-- O catálogo de tipos continua no código (src/lib/growth-conteudo.ts). Esta
-- tabela guarda só o que cada empresa mudou nele:
--   proprio=false — um tipo do catálogo que a empresa escondeu da lista;
--   proprio=true  — um tipo que a empresa criou (só nome).
-- Esconder não apaga histórico: os cards guardam a chave em demandas."tipoVideo".
-- Excluir um tipo próprio marca "excluido" e mantém o rótulo.
--
-- A chave é única por empresa; a de um tipo próprio é derivada do nome sem
-- caixa nem acento, então ela também é o índice único por nome.
--
-- Aditiva: o código antigo não lê esta tabela. Voltar = scripts/volta/.
CREATE TABLE "tipos_demanda_growth" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "chave" TEXT NOT NULL,
  "label" TEXT,
  "proprio" BOOLEAN NOT NULL DEFAULT false,
  "oculto" BOOLEAN NOT NULL DEFAULT false,
  "excluido" BOOLEAN NOT NULL DEFAULT false,
  "criadoPorId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "tipos_demanda_growth_pkey" PRIMARY KEY ("id"),
  -- Tipo próprio sempre tem nome; linha do catálogo nunca é "excluída".
  CONSTRAINT "tipos_demanda_growth_proprio_check" CHECK (
    ("proprio" AND "label" IS NOT NULL AND length(btrim("label")) > 0)
    OR (NOT "proprio" AND NOT "excluido"))
);
CREATE UNIQUE INDEX "tipos_demanda_growth_organizacaoId_chave_key"
  ON "tipos_demanda_growth"("organizacaoId", "chave");
CREATE INDEX "tipos_demanda_growth_organizacaoId_idx" ON "tipos_demanda_growth"("organizacaoId");
ALTER TABLE "tipos_demanda_growth" ADD CONSTRAINT "tipos_demanda_growth_organizacaoId_fkey"
  FOREIGN KEY ("organizacaoId") REFERENCES "organizacoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Isolada por empresa como as outras. Excluir é marcação, mas DELETE fica
-- liberado como nas demais tabelas de configuração da empresa.
ALTER TABLE "tipos_demanda_growth" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tipos_demanda_growth" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON "tipos_demanda_growth" FROM PUBLIC, app_auth, app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "tipos_demanda_growth" TO app_user;
CREATE POLICY "tipos_demanda_growth_org" ON "tipos_demanda_growth" TO app_user
USING ("organizacaoId"=current_setting('app.org_id',true))
WITH CHECK ("organizacaoId"=current_setting('app.org_id',true));

-- Fora da API do Supabase (ver 20261005140000 e 20261030200000).
DO $$
DECLARE papel TEXT;
BEGIN
  FOREACH papel IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel) THEN
      EXECUTE format('REVOKE ALL ON "tipos_demanda_growth" FROM %I', papel);
    END IF;
  END LOOP;
END $$;
