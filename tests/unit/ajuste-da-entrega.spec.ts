import { describe, expect, it } from "vitest"
import {
  ajusteEmAberto, arquivosDaVersaoReprovada, avisoDaVersaoNova, avisoDoAjuste,
  chaveDaEntregaPronta, quemPediuOAjuste, resumoDoAjuste,
} from "@/lib/ajuste-da-entrega"
import { STATUS_PARA_COLUNA, producaoConcluida } from "@/lib/status"
import { destinatariosDoAviso, type DadosAvisoKanban } from "@/lib/kanban-avisos"
import { resumoDoPedido, type PedidoParaResumir } from "@/lib/meus-pedidos"
import { ABA_DA_ACAO, PODE_ENVIAR_PARA_APROVACAO, abaInicial } from "@/lib/job-fase"

// A revisão do vídeo (Giovani, 16/12/2026): o ajuste volta para a Edição num
// passo só, a versão reprovada sai das entregas, e cada um lê o que precisa.

describe("o ajuste mora na Edição", () => {
  it("ajuste_solicitado é coluna Edição, e a produção continua aberta", () => {
    expect(STATUS_PARA_COLUNA.ajuste_solicitado).toBe("edicao")
    expect(producaoConcluida({ statusVisivel: STATUS_PARA_COLUNA.ajuste_solicitado })).toBe(false)
  })

  it("a ficha abre no pedido de ajuste e oferece enviar a nova versão", () => {
    expect(abaInicial({ statusInterno: "ajuste_solicitado", statusVisivel: "edicao" })).toBe("aprovacao")
    expect(ABA_DA_ACAO.ajuste_solicitado).toBe("aprovacao")
    expect(PODE_ENVIAR_PARA_APROVACAO).toContain("ajuste_solicitado")
  })
})

describe("ajuste em aberto", () => {
  const voltou = { status: "feedback_solicitado", comentario: "[0:12] tirar\n a logo antiga", aprovadoPor: "Julie", updatedAt: "2026-12-16T14:48:10.000Z" }

  it("vale enquanto o card está na edição e a última versão voltou com ajuste", () => {
    expect(ajusteEmAberto({ statusInterno: "ajuste_solicitado", ultima: voltou })).toEqual({
      comentario: "[0:12] tirar\n a logo antiga",
      resumo: "[0:12] tirar a logo antiga",
      pedidoPor: "Julie",
      quando: "2026-12-16T14:48:10.000Z",
    })
    // Arrastado dentro da Edição, o ajuste continua lá.
    expect(ajusteEmAberto({ statusInterno: "editando", ultima: voltou })?.pedidoPor).toBe("Julie")
  })

  it("some quando a versão nova sai, quando aprova, ou sem versão nenhuma", () => {
    expect(ajusteEmAberto({ statusInterno: "revisao_pendente", ultima: voltou })).toBeNull()
    expect(ajusteEmAberto({ statusInterno: "aprovado", ultima: voltou })).toBeNull()
    expect(ajusteEmAberto({ statusInterno: "editando", ultima: { ...voltou, status: "pendente" } })).toBeNull()
    expect(ajusteEmAberto({ statusInterno: "ajuste_solicitado", ultima: null })).toBeNull()
  })

  it("pelo link sem nome, quem pediu é o cliente; sem texto, diz que não há detalhe", () => {
    const r = ajusteEmAberto({ statusInterno: "ajuste_solicitado", ultima: { ...voltou, aprovadoPor: null, comentario: "  " } })
    expect(r).toMatchObject({ pedidoPor: "o cliente (pelo link)", comentario: "Ajuste pedido, sem detalhe." })
    expect(quemPediuOAjuste("  ")).toBe("o cliente (pelo link)")
  })

  it("o resumo cabe no card e corta numa palavra", () => {
    const longo = "Trocar a música de fundo por uma mais animada e tirar a parte em que o doutor aparece de costas no consultório"
    const r = resumoDoAjuste(longo, 60)
    expect(r.length).toBeLessThanOrEqual(61)
    expect(r.endsWith("…")).toBe(true)
    expect(longo.startsWith(r.slice(0, -1))).toBe(true)
    expect(resumoDoAjuste("curto")).toBe("curto")
  })
})

describe("a versão reprovada sai das entregas", () => {
  const arquivos = [
    { id: "a", tipoArquivo: "final", url: "/api/midia/v1.mp4", originalUrl: null },
    { id: "b", tipoArquivo: "final", url: "/api/midia/v1-preview.mp4", originalUrl: "/api/midia/v1.mov" },
    { id: "c", tipoArquivo: "final", url: "/api/midia/outro.mp4", originalUrl: null },
    { id: "d", tipoArquivo: "bruto", url: "/api/midia/v1.mp4", originalUrl: null },
  ]

  it("só o vídeo final daquela versão — pelo endereço ou pelo original convertido", () => {
    expect(arquivosDaVersaoReprovada(arquivos, "/api/midia/v1.mp4")).toEqual(["a"])
    expect(arquivosDaVersaoReprovada(arquivos, "/api/midia/v1.mov")).toEqual(["b"])
  })

  it("link externo que não é arquivo do card não tira nada", () => {
    expect(arquivosDaVersaoReprovada(arquivos, "https://drive.google.com/x")).toEqual([])
    expect(arquivosDaVersaoReprovada(arquivos, " ")).toEqual([])
  })
})

describe("os avisos", () => {
  it("a versão nova diz que é a versão nova, qual ajuste responde e o que se espera", () => {
    const msg = avisoDaVersaoNova({
      primeiroNome: "Julie", codigo: "VOP-26-0147", titulo: "Depoimento", link: "https://nuflow.test/aprovar/tok",
      dias: 30, ehArte: false, versao: 2, ajuste: { comentario: "trocar \"elle\" por \"ele\"", quando: "2026-12-16T14:48:10.000Z" },
    })
    expect(msg).toContain("versão 2")
    expect(msg).toContain("16/12")
    expect(msg).toContain('trocar "elle" por "ele"')
    expect(msg).toContain("*aprove*")
    expect(msg).toContain("*outro ajuste*")
    expect(msg).toContain("https://nuflow.test/aprovar/tok")
  })

  it("a primeira entrega continua a de sempre", () => {
    const msg = avisoDaVersaoNova({ primeiroNome: "Ana", codigo: "V-1", titulo: "T", link: "https://x/aprovar/t", dias: 30, ehArte: false, versao: 1 })
    expect(msg).toContain("Vídeo pronto para aprovação")
    expect(msg).not.toContain("versão")
  })

  it("o ajuste diz que o card voltou para a Edição e com quem", () => {
    const msg = avisoDoAjuste({ codigo: "V-1", titulo: "T", pedidoPor: "Julie", porDentro: true, comentario: "tirar a logo", quemEdita: "João", ehArte: false })
    expect(msg).toContain("Pedido por: Julie")
    expect(msg).toContain("voltou para *Edição* com João")
    expect(msg).toContain('"tirar a logo"')
    const cliente = avisoDoAjuste({ codigo: "V-1", titulo: "T", pedidoPor: "o cliente (pelo link)", porDentro: false, comentario: null, quemEdita: null, ehArte: false })
    expect(cliente).toContain("Pedido pelo cliente\n")
  })

  it("a rota do link e o quadro usam a mesma chave: quem pediu recebe uma mensagem só", () => {
    const link = "https://nuflow.test/aprovar/abc123"
    const base: DadosAvisoKanban = {
      statusNovo: "revisao_pendente", codigo: "V-1", titulo: "T", telefoneVideomaker: null, telefoneEditor: null,
      telefonesExecutores: [], telefoneSolicitanteSistema: "+55 (31) 98888-7777", telefoneSolicitanteWhatsapp: null,
      telefonesGestores: [], telefonesSocial: [], autorTelefone: null, autorNome: "Edu", autorEhGestor: false, linkAprovacao: link,
    }
    const quemPediu = destinatariosDoAviso(base).find((d) => d.papel === "solicitante")!
    expect(quemPediu.chave).toBe(chaveDaEntregaPronta(link, "5531988887777"))
    // Outras etapas seguem com a chave do dia, como antes.
    expect(destinatariosDoAviso({ ...base, statusNovo: "editando" }).find((d) => d.papel === "solicitante")?.chave).toBeUndefined()
  })
})

describe("Meus Pedidos, para quem pediu", () => {
  const pedido = (p: Partial<PedidoParaResumir>): PedidoParaResumir => ({
    titulo: "Vídeo", statusInterno: "planejamento", statusVisivel: "producao", ehGravacao: false, podeAprovar: true, entregaPendente: false, ...p,
  })

  it("a versão nova de um ajuste é dita assim, e é a vez de quem pediu", () => {
    const r = resumoDoPedido(pedido({ statusInterno: "revisao_pendente", statusVisivel: "aprovacao", entregaPendente: true, novaVersaoDoAjuste: true }), "2026-12-16")
    expect(r).toMatchObject({ situacao: "Nova versão com o seu ajuste: aprove ou peça outro ajuste", tom: "voce", esperandoVoce: true })
  })

  it("o ajuste em correção diz quando foi pedido, mesmo arrastado dentro da Edição", () => {
    const r = resumoDoPedido(pedido({ statusInterno: "editando", statusVisivel: "edicao", ajustePedidoEm: "2026-12-16T14:48:10.000Z" }), "2026-12-16")
    expect(r).toMatchObject({ situacao: "Ajuste pedido em 16/12, em correção", tom: "andamento", esperandoVoce: false })
  })
})
