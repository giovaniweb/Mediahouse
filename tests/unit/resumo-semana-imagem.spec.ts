import { describe, it, expect } from "vitest"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { FichaDaSemana } from "@/lib/resumo-semana"
import { ALTURA_RESUMO, LARGURA_RESUMO, imagemDoResumo, nomeDoArquivo, pngDoResumo } from "@/lib/resumo-semana-imagem"

// Dados de mentira, no formato da ficha.
export const fichaDeExemplo = (area: FichaDaSemana["area"]): FichaDaSemana => ({
  area, semana: { de: "2026-12-07", ate: "2026-12-13" }, emCurso: false,
  entregues: { total: 21, anterior: 19, videos: 25 },
  movimento: { criadas: 15, andaram: 39, ajustes: 3 },
  abertas: area === "growth"
    ? { total: 61, colunas: ["Backlog", "Conteúdos", "Para fazer", "Fazendo", "Para aprovação", "Programado", "Impedimento"].map((label, i) => ({ id: `c${i}`, label, demandas: [7, 14, 12, 4, 8, 13, 3][i] })) }
    : { total: 75, colunas: ["Entrada", "Produção", "Edição", "Aprovação", "Para Postar"].map((label, i) => ({ id: `c${i}`, label, demandas: [14, 19, 7, 4, 31][i] })) },
  atrasadas: 9,
  aguardandoCliente: { total: 3, mediaDias: 4, maisAntigos: [{ id: "x", codigo: "VOP-1", titulo: "X", detalhe: "há 6 dias", href: "/demandas/x", dias: 6 }] },
  gravacoes: area === "audiovisual" ? { feitas: 1, proximas: null, lista: [] } : null,
  listaEntregues: [],
  acumulado: { mes: { de: "2026-12-01", ate: "2026-12-13", entregues: 40, criadas: 30 }, ano: { de: "2026-01-01", ate: "2026-12-13", entregues: 1234, criadas: 1310 } },
  geradoEm: "2026-12-18T20:00:00.000Z",
})

/** Largura e altura do PNG, lidas do cabeçalho IHDR. */
const tamanho = (png: Buffer) => ({ largura: png.readUInt32BE(16), altura: png.readUInt32BE(20) })

describe("imagem do resumo da semana", () => {
  it.each(["audiovisual", "growth"] as const)("desenha a ficha do %s em PNG retrato", async (area) => {
    const png = await pngDoResumo(fichaDeExemplo(area))
    expect(png.subarray(1, 4).toString()).toBe("PNG")
    expect(tamanho(png)).toEqual({ largura: LARGURA_RESUMO, altura: ALTURA_RESUMO })
    // Para olhar: RESUMO_PNG_DIR=/pasta npx vitest run tests/unit/resumo-semana-imagem.spec.ts
    if (process.env.RESUMO_PNG_DIR) await writeFile(join(process.env.RESUMO_PNG_DIR, nomeDoArquivo(fichaDeExemplo(area))), png)
  }, 30_000)

  it("sai no formato da Evolution", async () => {
    const img = await imagemDoResumo(fichaDeExemplo("growth"))
    expect(img).toMatchObject({ mimetype: "image/png", nomeArquivo: "resumo-growth-2026-12-07.png" })
    expect(Buffer.from(img.base64, "base64").subarray(1, 4).toString()).toBe("PNG")
  }, 30_000)
})
