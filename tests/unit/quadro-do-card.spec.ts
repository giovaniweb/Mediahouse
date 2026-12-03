import { describe, expect, it } from "vitest"
import { contratoEfetivo, mudancaDeQuadro, quadroDoCard, type MudancaDeQuadro } from "@/lib/quadro-do-card"

describe("quadroDoCard — Jobs ou Demandas", () => {
  it("videomaker externo escalado é Job, seja qual for o tipo", () => {
    expect(quadroDoCard({ tipoVideo: "reels", departamento: "audiovisual", videomakerId: "v", contratoVideomaker: "externo" })).toBe("jobs")
  })
  it("videomaker interno fica em Demandas, mesmo numa cobertura", () => {
    expect(quadroDoCard({ tipoVideo: "cobertura_evento", departamento: "eventos", videomakerId: "v", contratoVideomaker: "interno" })).toBe("demandas")
  })
  it("sem videomaker, a marca de cobertura decide — qualquer uma das duas", () => {
    expect(quadroDoCard({ tipoVideo: "cobertura_evento", departamento: "audiovisual" })).toBe("jobs")
    expect(quadroDoCard({ tipoVideo: "reels", departamento: "eventos" })).toBe("jobs")
    expect(quadroDoCard({ tipoVideo: "reels", departamento: "audiovisual" })).toBe("demandas")
  })
  it("contrato desconhecido conta como externo, o padrão do cadastro", () => {
    expect(quadroDoCard({ tipoVideo: "reels", departamento: "audiovisual", videomakerId: "v", contratoVideomaker: null })).toBe("jobs")
  })
  it("o contrato da empresa vence o do cadastro global", () => {
    expect(contratoEfetivo("externo", "interno")).toBe("externo")
    expect(contratoEfetivo(null, "interno")).toBe("interno")
    expect(contratoEfetivo(undefined, undefined)).toBeNull()
  })
})

// A troca de quadro e o quadro são UMA regra (03/12/2026). O VOP-26-0098 —
// reels, audiovisual, videomaker externo — ouvia "já está em Demandas" da
// conversão enquanto o quadro o mostrava em Gravações Externas.
describe("mudancaDeQuadro — paridade com quadroDoCard", () => {
  const tipos = [null, "reels", "cobertura_evento", "outro"]
  const departamentos = [null, "audiovisual", "eventos", "growth"]
  const escalas: Array<{ videomakerId: string | null; contratoVideomaker: string | null }> = [
    { videomakerId: null, contratoVideomaker: null },
    { videomakerId: "v", contratoVideomaker: "externo" },
    { videomakerId: "v", contratoVideomaker: "interno" },
    { videomakerId: "v", contratoVideomaker: null },
  ]
  const cards = tipos.flatMap((tipoVideo) => departamentos.flatMap((departamento) =>
    escalas.flatMap((e) => [false, true].map((espelhoAutomatico) => ({ tipoVideo, departamento, ...e, espelhoAutomatico })))))
  const aplicar = (card: (typeof cards)[number], m: Extract<MudancaDeQuadro, { tipo: "mudar" }>) => ({
    ...card, departamento: m.departamento, tipoVideo: m.tipoVideo,
    ...(m.soltaVideomaker ? { videomakerId: null, contratoVideomaker: null } : {}),
  })

  for (const destino of ["jobs", "demandas"] as const) {
    it(`para ${destino}: "já está" só quando o quadro diz que está; e o que muda leva ao destino`, () => {
      for (const card of cards) {
        const m = mudancaDeQuadro(card, destino)
        if (quadroDoCard(card) === destino) {
          expect(m, JSON.stringify(card)).toEqual({ tipo: "ja_esta" })
          continue
        }
        // Nunca "sucesso sem mudar": fora do destino, ou muda ou explica por quê.
        expect(m.tipo, JSON.stringify(card)).not.toBe("ja_esta")
        if (m.tipo === "mudar") expect(quadroDoCard(aplicar(card, m)), JSON.stringify(card)).toBe(destino)
      }
    })
  }

  it("o caso VOP-26-0098: sai de Gravações Externas soltando o videomaker externo, e volta", () => {
    const vop = { tipoVideo: "reels", departamento: "audiovisual", videomakerId: "v", contratoVideomaker: "externo" }
    expect(quadroDoCard(vop)).toBe("jobs")
    const ida = mudancaDeQuadro(vop, "demandas")
    expect(ida).toEqual({ tipo: "mudar", departamento: "audiovisual", tipoVideo: "reels", soltaVideomaker: true })
    const comoDemanda = { ...vop, videomakerId: null, contratoVideomaker: null }
    expect(quadroDoCard(comoDemanda)).toBe("demandas")
    const volta = mudancaDeQuadro(comoDemanda, "jobs")
    expect(volta).toEqual({ tipo: "mudar", departamento: "eventos", tipoVideo: "cobertura_evento", soltaVideomaker: false })
  })

  it("videomaker interno impede ir para Gravações Externas; espelho automático não troca de quadro aqui", () => {
    expect(mudancaDeQuadro({ tipoVideo: "reels", departamento: "audiovisual", videomakerId: "v", contratoVideomaker: "interno" }, "jobs").tipo).toBe("impossivel")
    expect(mudancaDeQuadro({ tipoVideo: "reels", departamento: "audiovisual", videomakerId: "v", contratoVideomaker: "interno", espelhoAutomatico: true }, "demandas").tipo).toBe("impossivel")
  })

  it("saindo da marca de cobertura, o tipo preferido vale; cobertura como preferido cai no neutro", () => {
    const cob = { tipoVideo: "cobertura_evento", departamento: "eventos" }
    expect(mudancaDeQuadro(cob, "demandas", { tipoVideo: "institucional" })).toMatchObject({ departamento: "audiovisual", tipoVideo: "institucional" })
    expect(mudancaDeQuadro(cob, "demandas", { tipoVideo: "cobertura_evento" })).toMatchObject({ departamento: "audiovisual", tipoVideo: "outro" })
  })
})
