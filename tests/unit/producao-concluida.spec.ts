import { describe, expect, it } from "vitest"
import { COLUNAS_PRODUCAO_CONCLUIDA, PRODUCAO_EM_ABERTO, STATUS_PARA_COLUNA, estaAtrasada, producaoConcluida } from "@/lib/status"
import { filtroConcluidas, recorteMetricas } from "@/lib/metricas-recorte"

// Aprovado pelo cliente = produção concluída (Giovani, 10/12/2026).
describe("produção concluída na aprovação do cliente", () => {
  it("aprovado e postagem pendente já são produção concluída; ajuste e revisão não", () => {
    expect(producaoConcluida({ statusVisivel: STATUS_PARA_COLUNA.aprovado })).toBe(true)
    expect(producaoConcluida({ statusVisivel: STATUS_PARA_COLUNA.postagem_pendente })).toBe(true)
    expect(producaoConcluida({ statusVisivel: STATUS_PARA_COLUNA.postado })).toBe(true)
    expect(producaoConcluida({ statusVisivel: STATUS_PARA_COLUNA.revisao_pendente })).toBe(false)
    expect(producaoConcluida({ statusVisivel: STATUS_PARA_COLUNA.ajuste_solicitado })).toBe(false)
    expect(producaoConcluida({ statusVisivel: STATUS_PARA_COLUNA.editando })).toBe(false)
    expect(producaoConcluida({ statusVisivel: null })).toBe(false)
  })
  it("o filtro de produção em aberto deixa de fora exatamente Para Postar e Concluído", () => {
    expect(PRODUCAO_EM_ABERTO).toEqual({ statusVisivel: { notIn: ["para_postar", "finalizado"] } })
    expect(COLUNAS_PRODUCAO_CONCLUIDA).toEqual(["para_postar", "finalizado"])
  })
  it("em Para Postar o prazo de produção não atrasa", () => {
    expect(estaAtrasada({ dataLimite: "2020-01-01", statusVisivel: "para_postar" })).toBe(false)
    expect(estaAtrasada({ dataLimite: "2020-01-01", statusVisivel: "edicao" })).toBe(true)
  })
  it("concluídas no período = data da produção concluída, sem exigir a coluna Concluído", () => {
    const r = recorteMetricas(new URLSearchParams("periodo=custom&de=2026-09-01&ate=2026-09-30"))
    const f = filtroConcluidas("org", r)
    expect(f).toEqual({ organizacaoId: "org", area: "audiovisual", producaoConcluidaEm: { gte: new Date(r.inicio), lt: new Date(r.fim) } })
    expect(f).not.toHaveProperty("statusVisivel")
  })
})
