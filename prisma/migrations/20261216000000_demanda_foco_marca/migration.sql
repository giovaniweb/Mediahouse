-- Equipamento | Institucional na demanda (16/12/2026).
--
-- Há vídeo que não é de um equipamento: é de um evento ou de uma marca (o
-- congresso em Paris, a borboleta da Body Health chegando em Paris). A demanda
-- passa a guardar do que ela é (`foco`) e, quando institucional, a marca.
--
-- A marca tem cadastro próprio por empresa (`marcas`), com os nomes do
-- Partnerzone da Contourline (a referência) e, quando a pasta de vídeos do
-- Drive tem outro nome, `pastaDrive` (o programa que arquiva o vídeo concluído
-- acha a pasta por ele). O equipamento passa a apontar para a sua marca
-- (`produtos.marcaId`), para a marca sair sozinha do equipamento. O Fabricante
-- do produto continua como está: tem outras grafias ("Contourline MED",
-- "Lutronic", "Innovar") e não serve de marca.
--
-- Aditiva: o código antigo não lê nada disto; demanda antiga fica com foco nulo
-- (= equipamento). Voltar = scripts/volta/20261216000000_demanda_foco_marca.sql.

CREATE TYPE "FocoDemanda" AS ENUM ('equipamento', 'institucional');

CREATE TABLE "marcas" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "pastaDrive" TEXT,
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "marcas_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "marcas_organizacaoId_fkey" FOREIGN KEY ("organizacaoId") REFERENCES "organizacoes"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "marcas_organizacaoId_nome_key" ON "marcas"("organizacaoId", "nome");
CREATE INDEX "marcas_organizacaoId_idx" ON "marcas"("organizacaoId");

-- Cada empresa vê só as suas. A aplicação lê; cadastro novo, por enquanto, é
-- pela migration/conexão administrativa.
ALTER TABLE "marcas" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    REVOKE ALL ON "marcas" FROM "app_user";
    GRANT SELECT, INSERT, UPDATE ON "marcas" TO "app_user";
    EXECUTE $p$CREATE POLICY "marcas_por_org" ON "marcas" TO "app_user"
      USING ("organizacaoId" = current_setting('app.org_id', true))
      WITH CHECK ("organizacaoId" = current_setting('app.org_id', true))$p$;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_auth') THEN
    REVOKE ALL ON "marcas" FROM "app_auth";
  END IF;
END $$;
REVOKE ALL ON "marcas" FROM PUBLIC;

ALTER TABLE "demandas" ADD COLUMN "foco" "FocoDemanda";
ALTER TABLE "demandas" ADD COLUMN "marcaId" TEXT;
CREATE INDEX "demandas_marcaId_idx" ON "demandas"("marcaId");
-- Apagar a marca não apaga a demanda: ela só perde a referência.
ALTER TABLE "demandas" ADD CONSTRAINT "demandas_marcaId_fkey"
  FOREIGN KEY ("marcaId") REFERENCES "marcas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- O equipamento aponta para a sua marca.
ALTER TABLE "produtos" ADD COLUMN "marcaId" TEXT;
CREATE INDEX "produtos_marcaId_idx" ON "produtos"("marcaId");
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_marcaId_fkey"
  FOREIGN KEY ("marcaId") REFERENCES "marcas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- As marcas da Contourline, como no Partnerzone (partnerzone.contourline.com.br),
-- com a pasta do Drive (NuFlow › 2026 › 12 - Dezembro) quando o nome difere.
-- Indiba não está no Partnerzone: fica de fora. Longiva entra sem pasta ainda.
-- Só para essa empresa, e só se ela existir; id fixo para a volta achar.
INSERT INTO "marcas" ("id", "organizacaoId", "nome", "pastaDrive", "ativo", "createdAt", "updatedAt")
SELECT 'marca_' || md5(o."id" || ':' || m.nome), o."id", m.nome, m.pasta, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "organizacoes" o
CROSS JOIN (VALUES
  ('Body Health', NULL),
  ('Contourline', 'Contourline Med'),
  ('Cynosure · Lutronic', 'Cynosure Lutronic'),
  ('Innove', NULL),
  ('Longiva', NULL),
  ('Lumenis', NULL),
  ('Visbody', NULL)
) AS m(nome, pasta)
WHERE o."id" = 'cmqfalbho0000u5gs46ok6e72'
ON CONFLICT ("organizacaoId", "nome") DO NOTHING;

-- Liga os equipamentos da Contourline à marca, pelo fabricante de hoje. Ficam
-- sem marca, para alguém escolher na tela: os do fabricante "Innovar"
-- (Ultralift, Xtonus — Innove? não confirmado) e os sem fabricante.
UPDATE "produtos" p
SET "marcaId" = 'marca_' || md5(p."organizacaoId" || ':' || de.marca)
FROM "fabricantes" f
JOIN (VALUES
  ('Body Health', 'Body Health'),
  ('Contourline', 'Contourline'),
  ('Contourline MED', 'Contourline'),
  ('Lutronic', 'Cynosure · Lutronic'),
  ('Lumenis', 'Lumenis'),
  ('Visbody', 'Visbody')
) AS de(fabricante, marca) ON de.fabricante = f."nome"
WHERE p."fabricanteId" = f."id"
  AND p."organizacaoId" = 'cmqfalbho0000u5gs46ok6e72'
  AND f."organizacaoId" = p."organizacaoId"
  AND p."marcaId" IS NULL
  AND EXISTS (SELECT 1 FROM "marcas" m WHERE m."id" = 'marca_' || md5(p."organizacaoId" || ':' || de.marca));
