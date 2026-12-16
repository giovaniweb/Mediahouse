import { describe, expect, it } from "vitest"
import { STATUS_PARA_COLUNA } from "@/lib/status"
import { STATUS_ENTREGUE_PARA_APROVACAO, TRABALHO_DO_EXECUTOR_EM_ABERTO, dataDaEntrega, estadoDaEntrega, resumirEntregas, trabalhoDoExecutorAberto } from "@/lib/entrega-executor"
import { demandaAberta, regrasDemanda } from "@/lib/regras-operacionais"

// Entregue, aguardando aprovação (Giovani, 16/12/2026).
const c = (statusInterno: keyof typeof STATUS_PARA_COLUNA, extra: Record<string, unknown> = {}) =>
  ({ statusInterno, statusVisivel: STATUS_PARA_COLUNA[statusInterno], ...extra })

describe("entregue, aguardando aprovação", () => {
  it("edição finalizada e revisão pendente saem do trabalho em aberto de quem produz; ajuste e impedimento não", () => {
    expect(STATUS_ENTREGUE_PARA_APROVACAO).toEqual(["edicao_finalizada", "revisao_pendente"])
    expect(trabalhoDoExecutorAberto(c("revisao_pendente"))).toBe(false)
    expect(trabalhoDoExecutorAberto(c("edicao_finalizada"))).toBe(false)
    expect(trabalhoDoExecutorAberto(c("aprovado"))).toBe(false)
    expect(trabalhoDoExecutorAberto(c("ajuste_solicitado"))).toBe(true)
    // Coerente com a conversa de revisão, que leva o ajuste para a coluna Edição.
    expect(trabalhoDoExecutorAberto({ statusInterno: "ajuste_solicitado", statusVisivel: "edicao" })).toBe(true)
    expect(trabalhoDoExecutorAberto(c("impedimento"))).toBe(true)
    expect(trabalhoDoExecutorAberto(c("editando"))).toBe(true)
  })
  it("o filtro Prisma vai num AND, sem colidir com outro filtro de statusInterno", () => {
    expect(TRABALHO_DO_EXECUTOR_EM_ABERTO).toEqual({ AND: [
      { statusVisivel: { notIn: ["para_postar", "finalizado"] } },
      { statusInterno: { notIn: ["edicao_finalizada", "revisao_pendente"] } },
    ] })
  })
  it("estado: aprovado, aguardando, cancelado e em aberto", () => {
    expect(estadoDaEntrega(c("revisao_pendente"))).toBe("aguardando_aprovacao")
    expect(estadoDaEntrega(c("impedimento", { entregueParaAprovacaoEm: new Date() }))).toBe("aguardando_aprovacao")
    expect(estadoDaEntrega(c("impedimento"))).toBe("em_aberto")
    expect(estadoDaEntrega(c("aprovado", { producaoConcluidaEm: new Date() }))).toBe("aprovado")
    // Card antigo em Concluído sem data nenhuma (os 52 de março do Alan) conta como aprovado.
    expect(estadoDaEntrega(c("entregue_cliente"))).toBe("aprovado")
    expect(estadoDaEntrega(c("encerrado"))).toBe("cancelado")
    expect(estadoDaEntrega(c("encerrado", { producaoConcluidaEm: new Date() }))).toBe("aprovado")
    expect(estadoDaEntrega(c("editando"))).toBe("em_aberto")
  })
  it("resumo separa aprovadas de aguardando; data da entrega prefere a ida para aprovação", () => {
    expect(resumirEntregas([c("revisao_pendente"), c("aprovado"), c("postado"), c("editando"), c("encerrado")]))
      .toEqual({ entregues: 3, aprovadas: 2, aguardandoAprovacao: 1 })
    const ida = new Date("2026-12-01T12:00:00Z"), aprov = new Date("2026-12-05T12:00:00Z")
    expect(dataDaEntrega({ entregueParaAprovacaoEm: ida, producaoConcluidaEm: aprov })).toEqual(ida)
    expect(dataDaEntrega({ producaoConcluidaEm: aprov })).toEqual(aprov)
    expect(dataDaEntrega({})).toBeNull()
  })
  it("prazo e 'sem movimento' não cobram quem produz enquanto a peça aguarda aprovação", () => {
    const agora = new Date("2026-12-16T15:00:00Z")
    const base = { updatedAt: new Date("2026-12-01T12:00:00Z"), dataLimite: new Date("2026-12-10T00:00:00Z"), area: "audiovisual", linkFinal: null, dataCaptacao: null }
    expect(demandaAberta(c("revisao_pendente"))).toBe(false)
    expect(regrasDemanda({ ...base, ...c("revisao_pendente") } as never, false, agora)).toEqual([])
    expect(regrasDemanda({ ...base, ...c("ajuste_solicitado") } as never, false, agora)).toEqual(["prazo_vencido", "sem_movimento"])
  })
})
