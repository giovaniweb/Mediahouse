import { describe, it, expect } from "vitest"
import { diasDesde, intervaloDaSemana, lerSemana, rotuloDaSemana, semanaAntes, semanaAtual, semanaDoDia, ultimasSemanas } from "@/lib/semana"
import { recorteMetricas } from "@/lib/metricas-recorte"
import { contarMovimento, inicioDaEspera, periodosAcumulados, type FichaDaSemana } from "@/lib/resumo-semana"
import { chaveDoResumo, comparacao, legendaDoRelatorio, lerChaveDoResumo, textoDoResumo } from "@/lib/resumo-semana-texto"

// Quarta, 16/12/2026, 15h em São Paulo.
const quarta = new Date("2026-12-16T18:00:00Z")

describe("semana de segunda a domingo, em São Paulo", () => {
  it("qualquer dia cai na sua semana", () => {
    expect(semanaDoDia("2026-12-14")).toEqual({ de: "2026-12-14", ate: "2026-12-20" }) // segunda
    expect(semanaDoDia("2026-12-16")).toEqual({ de: "2026-12-14", ate: "2026-12-20" }) // quarta
    expect(semanaDoDia("2026-12-20")).toEqual({ de: "2026-12-14", ate: "2026-12-20" }) // domingo
  })

  it("vira o mês e o ano", () => {
    expect(semanaDoDia("2026-12-01")).toEqual({ de: "2026-11-30", ate: "2026-12-06" })
    expect(semanaDoDia("2027-01-01")).toEqual({ de: "2026-12-28", ate: "2027-01-03" })
  })

  it("a virada é a meia-noite de São Paulo, não a de UTC", () => {
    // Domingo 20/12 às 22h em Brasília já é segunda 21/12 em UTC: ainda é a semana de 14/12.
    expect(semanaAtual(new Date("2026-12-21T01:00:00Z"))).toEqual({ de: "2026-12-14", ate: "2026-12-20" })
    // Segunda 21/12 à 0h01 em Brasília: semana nova.
    expect(semanaAtual(new Date("2026-12-21T03:01:00Z"))).toEqual({ de: "2026-12-21", ate: "2026-12-27" })
  })

  it("o recorte da semana vai da meia-noite de segunda à de segunda seguinte, em -03:00", () => {
    const r = recorteMetricas(new URLSearchParams({ area: "growth", de: "2026-12-07", ate: "2026-12-13" }), quarta)
    expect(r).toMatchObject({ area: "design", inicio: "2026-12-07T03:00:00.000Z", fim: "2026-12-14T03:00:00.000Z" })
  })

  it("semana anterior, lista do seletor e rótulos", () => {
    const atual = semanaAtual(quarta)
    expect(semanaAntes(atual)).toEqual({ de: "2026-12-07", ate: "2026-12-13" })
    expect(ultimasSemanas(3, quarta).map((s) => s.de)).toEqual(["2026-12-14", "2026-12-07", "2026-11-30"])
    expect(rotuloDaSemana(atual, quarta)).toBe("Esta semana")
    expect(rotuloDaSemana(semanaAntes(atual), quarta)).toBe("Semana passada")
    expect(rotuloDaSemana(semanaAntes(atual, 2), quarta)).toBe("Semana de 30/11 a 06/12")
    expect(intervaloDaSemana(atual)).toBe("14/12 a 20/12")
  })

  it("lê o ?semana=: vazio é a atual, futuro e lixo são recusados", () => {
    expect(lerSemana(null, quarta)).toEqual({ de: "2026-12-14", ate: "2026-12-20" })
    expect(lerSemana("2026-12-10", quarta)).toEqual({ de: "2026-12-07", ate: "2026-12-13" })
    expect(lerSemana("2026-12-21", quarta)).toBeNull()
    for (const v of ["2026-02-30", "16/12/2026", "2026-12-1", "x"]) expect(lerSemana(v, quarta)).toBeNull()
  })

  it("dias de espera contam pelo calendário de São Paulo", () => {
    // 15/12 às 23h em Brasília (16/12 02h UTC) até 16/12 às 15h: 1 dia.
    expect(diasDesde(new Date("2026-12-16T02:00:00Z"), quarta)).toBe(1)
    expect(diasDesde(new Date("2026-12-16T12:00:00Z"), quarta)).toBe(0)
  })
})

describe("movimento e espera, pelo histórico", () => {
  const h = (demandaId: string, statusAnterior: string | null, statusNovo: string) => ({ demandaId, statusAnterior, statusNovo })

  it("andar de coluna conta cada card uma vez; mudança dentro da coluna e evento não contam", () => {
    const lista = [
      h("a", "planejamento", "editor_atribuido"), // Produção → Edição
      h("a", "editando", "edicao_finalizada"),    // Edição → Aprovação (mesmo card)
      h("b", "fila_edicao", "editando"),          // dentro de Edição
      h("c", null, "pedido_criado"),              // nasceu
      h("d", "revisao_pendente", "ajuste_solicitado"), // ajuste volta o card para a Edição: anda e é ajuste
      h("e", "editando", "edicao_campos"),        // evento, não etapa
    ]
    expect(contarMovimento("audiovisual", lista)).toEqual({ andaram: 2, ajustes: 1 })
  })

  it("o Growth anda pelas colunas dele", () => {
    // fila_edicao → editando é Para fazer → Fazendo no Growth (no Audiovisual, Edição → Edição).
    expect(contarMovimento("growth", [h("a", "fila_edicao", "editando")])).toEqual({ andaram: 1, ajustes: 0 })
    // Ajuste volta para Fazendo: anda e conta como ajuste.
    expect(contarMovimento("growth", [h("b", "revisao_pendente", "ajuste_solicitado")])).toEqual({ andaram: 1, ajustes: 1 })
  })

  it("a espera começa na última entrada vinda de fora dela", () => {
    const t = (d: string) => new Date(`2026-12-${d}T15:00:00Z`)
    const historicos = [ // do mais recente para o mais antigo
      { statusAnterior: "edicao_finalizada", statusNovo: "revisao_pendente", createdAt: t("12") },
      { statusAnterior: "editando", statusNovo: "edicao_finalizada", createdAt: t("10") },
      { statusAnterior: "editando", statusNovo: "edicao_finalizada", createdAt: t("02") }, // rodada anterior
    ]
    expect(inicioDaEspera(historicos, t("15"))).toEqual(t("10"))
    expect(inicioDaEspera([], t("15"))).toEqual(t("15"))
  })
})

describe("acumulado do mês e do ano", () => {
  it("vai do dia 1 até o domingo da semana; o mês é o do domingo", () => {
    expect(periodosAcumulados({ de: "2026-12-07", ate: "2026-12-13" })).toEqual({ mes: { de: "2026-12-01", ate: "2026-12-13" }, ano: { de: "2026-01-01", ate: "2026-12-13" } })
    // Semana que vira o mês: o mês é dezembro, só de 01 a 06.
    expect(periodosAcumulados({ de: "2026-11-30", ate: "2026-12-06" }).mes).toEqual({ de: "2026-12-01", ate: "2026-12-06" })
    // Semana que vira o ano: o ano é o novo.
    expect(periodosAcumulados({ de: "2026-12-28", ate: "2027-01-03" }).ano).toEqual({ de: "2027-01-01", ate: "2027-01-03" })
  })
})

describe("texto para o WhatsApp", () => {
  it("compara com a semana anterior", () => {
    expect(comparacao(21, 19)).toBe("+2 que a semana anterior (19)")
    expect(comparacao(15, 31)).toBe("−16 que a semana anterior (31)")
    expect(comparacao(4, 4)).toBe("igual à semana anterior")
  })

  it("monta uma ficha por área, com a lista e o 'e mais'", () => {
    const ficha: FichaDaSemana = {
      area: "audiovisual", semana: { de: "2026-12-07", ate: "2026-12-13" }, emCurso: false,
      entregues: { total: 3, anterior: 1, videos: 4 },
      movimento: { criadas: 2, andaram: 5, ajustes: 1 },
      abertas: { total: 4, colunas: [{ id: "entrada", label: "Entrada", demandas: 3 }, { id: "edicao", label: "Edição", demandas: 1 }, { id: "aprovacao", label: "Aprovação", demandas: 0 }] },
      atrasadas: 1,
      aguardandoCliente: { total: 1, mediaDias: 2, maisAntigos: [{ id: "x", codigo: "VOP-1", titulo: "X", detalhe: "há 2 dias", href: "/demandas/x", dias: 2 }] },
      gravacoes: { feitas: 1, proximas: null, lista: [] },
      listaEntregues: [{ id: "a", codigo: "VOP-9", titulo: "Vídeo A", detalhe: "Ana · Bia", href: "/demandas/a" }],
      acumulado: { mes: { de: "2026-12-01", ate: "2026-12-13", entregues: 12, criadas: 1 }, ano: { de: "2026-01-01", ate: "2026-12-13", entregues: 480, criadas: 510 } },
      geradoEm: quarta.toISOString(),
    }
    const texto = textoDoResumo([ficha], "Semana passada")
    expect(texto).toContain("📊 *Resumo da semana* — Semana passada (07/12 a 13/12)")
    expect(texto).toContain("✅ Entregues (aprovados): *3* — +2 que a semana anterior (1)")
    expect(texto).toContain("2 criadas, 5 andaram de coluna, 1 pedido de ajuste")
    expect(texto).toContain("📂 Abertas agora: *4* (Entrada 3, Edição 1)")
    expect(texto).toContain("(a mais antiga há 2 dias)")
    expect(texto).toContain("📅 No mês (01/12 a 13/12): 12 entregues, 1 criada")
    expect(texto).toContain("🗓️ No ano (01/01 a 13/12): 480 entregues, 510 criadas")
    expect(texto).toContain("🎥 Gravações externas: 1 feita")
    expect(texto).not.toContain("próximas")
    expect(texto).toContain("• VOP-9 — Vídeo A (Ana · Bia)\n• e mais 2")
    expect(textoDoResumo([], "x")).toBe("")
  })
})

describe("relatório de sexta: chave e legenda", () => {
  it("a chave vai e volta, e recusa o que não é dela", () => {
    const chave = chaveDoResumo("growth", "2026-12-14", "cmn28j6zw000004js3te7x110")
    expect(chave).toBe("resumosemana:v1:growth:2026-12-14:cmn28j6zw000004js3te7x110")
    expect(chave.length).toBeLessThanOrEqual(128)
    expect(lerChaveDoResumo(chave)).toEqual({ area: "growth", de: "2026-12-14", usuarioId: "cmn28j6zw000004js3te7x110" })
    expect(lerChaveDoResumo("fimdodia:v1:x:2026-12-14")).toBeNull()
    expect(lerChaveDoResumo("resumosemana:v1:social:2026-12-14:x")).toBeNull()
    expect(lerChaveDoResumo("resumosemana:v1:growth:ontem:x")).toBeNull()
  })

  it("a legenda é curta e se lê sem a imagem", () => {
    const f: FichaDaSemana = {
      area: "audiovisual", semana: { de: "2026-12-07", ate: "2026-12-13" }, emCurso: false,
      entregues: { total: 21, anterior: 19, videos: 0 }, movimento: { criadas: 15, andaram: 39, ajustes: 3 },
      abertas: { total: 75, colunas: [] }, atrasadas: 9,
      aguardandoCliente: { total: 3, mediaDias: 4, maisAntigos: [] },
      gravacoes: { feitas: 1, proximas: null, lista: [] }, listaEntregues: [],
      acumulado: { mes: { de: "2026-12-01", ate: "2026-12-13", entregues: 40, criadas: 30 }, ano: { de: "2026-01-01", ate: "2026-12-13", entregues: 900, criadas: 950 } },
      geradoEm: quarta.toISOString(),
    }
    const legenda = legendaDoRelatorio(f, "https://nuflow.space/resumo-semana")
    expect(legenda).toBe([
      "📊 *Resumo da semana — Audiovisual* (07/12 a 13/12)",
      "✅ *21* entregues — +2 que a semana anterior (19)",
      "📅 No mês: 40 · no ano: 900",
      "📂 75 abertas · ⏰ 9 atrasadas · 👀 3 com o cliente",
      "🎥 1 gravação externa feita",
      "",
      "Detalhes: https://nuflow.space/resumo-semana",
    ].join("\n"))
    expect(legenda.length).toBeLessThan(1000)
  })
})
