-- Equipamento | Institucional na demanda (16/12/2026).
--
-- Há vídeo que não é de um equipamento: é de um evento ou de uma marca (o
-- congresso em Paris, a borboleta da Body Health chegando em Paris). A demanda
-- passa a guardar do que ela é (`foco`) e, quando institucional, a marca.
--
-- A marca é um Fabricante da empresa — o mesmo cadastro que o Produto já usa,
-- editável na tela de Produtos. Nada de tabela nova.
--
-- Aditiva: o código antigo não lê as colunas novas; demanda antiga fica com
-- foco nulo (= equipamento). Voltar = scripts/volta/20261216000000_demanda_foco_marca.sql.

CREATE TYPE "FocoDemanda" AS ENUM ('equipamento', 'institucional');

ALTER TABLE "demandas" ADD COLUMN "foco" "FocoDemanda";
ALTER TABLE "demandas" ADD COLUMN "marcaId" TEXT;

CREATE INDEX "demandas_marcaId_idx" ON "demandas"("marcaId");

-- Apagar a marca não apaga a demanda: ela só perde a referência.
ALTER TABLE "demandas" ADD CONSTRAINT "demandas_marcaId_fkey"
  FOREIGN KEY ("marcaId") REFERENCES "fabricantes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- As marcas que faltavam na Contourline. As outras do pedido do Giovani já
-- estavam cadastradas como fabricante (Body Health, Contourline, Lumenis,
-- Lutronic). Só para essa empresa, e só se ela existir; não duplica.
INSERT INTO "fabricantes" ("id", "organizacaoId", "nome", "ativo", "createdAt", "updatedAt")
SELECT 'marca_' || md5(o."id" || ':' || m.nome), o."id", m.nome, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "organizacoes" o
CROSS JOIN (VALUES ('Innove'), ('Cynosure'), ('Indiba')) AS m(nome)
WHERE o."id" = 'cmqfalbho0000u5gs46ok6e72'
ON CONFLICT ("organizacaoId", "nome") DO NOTHING;
