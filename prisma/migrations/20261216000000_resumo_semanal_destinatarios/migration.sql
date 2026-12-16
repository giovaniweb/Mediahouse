-- Relatório de sexta (16/12/2026): quem recebe a imagem do resumo da semana de
-- cada departamento. O Giovani: "Do Audiovisual, manda para mim. Do Growth,
-- manda para o Thalisson." Cada linha é uma pessoa da empresa que recebe a
-- ficha de UM departamento ("audiovisual" ou "growth").
--
-- Sem linha para o departamento, o envio usa o padrão (admin e gestores ativos
-- da empresa que atuam na área; src/lib/resumo-semana-envio.ts). O envio em si
-- só acontece com o módulo "resumo" ligado, que nasce desligado.
--
-- Aditiva: o código antigo não lê esta tabela. Voltar = scripts/volta/.
CREATE TABLE "resumo_semanal_destinatarios" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "area" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "criadoPorId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "resumo_semanal_destinatarios_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "resumo_semanal_destinatarios_area_check" CHECK ("area" IN ('audiovisual', 'growth'))
);
CREATE UNIQUE INDEX "resumo_semanal_destinatarios_organizacaoId_area_usuarioId_key"
  ON "resumo_semanal_destinatarios"("organizacaoId", "area", "usuarioId");
CREATE INDEX "resumo_semanal_destinatarios_organizacaoId_idx" ON "resumo_semanal_destinatarios"("organizacaoId");
ALTER TABLE "resumo_semanal_destinatarios" ADD CONSTRAINT "resumo_semanal_destinatarios_organizacaoId_fkey"
  FOREIGN KEY ("organizacaoId") REFERENCES "organizacoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "resumo_semanal_destinatarios" ADD CONSTRAINT "resumo_semanal_destinatarios_usuarioId_fkey"
  FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Isolada por empresa como as outras tabelas de configuração.
ALTER TABLE "resumo_semanal_destinatarios" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "resumo_semanal_destinatarios" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON "resumo_semanal_destinatarios" FROM PUBLIC, app_auth, app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "resumo_semanal_destinatarios" TO app_user;
CREATE POLICY "resumo_semanal_destinatarios_org" ON "resumo_semanal_destinatarios" TO app_user
USING ("organizacaoId"=current_setting('app.org_id',true))
WITH CHECK ("organizacaoId"=current_setting('app.org_id',true));

-- Fora da API do Supabase (ver 20261005140000 e 20261030200000).
DO $$
DECLARE papel TEXT;
BEGIN
  FOREACH papel IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel) THEN
      EXECUTE format('REVOKE ALL ON "resumo_semanal_destinatarios" FROM %I', papel);
    END IF;
  END LOOP;
END $$;
