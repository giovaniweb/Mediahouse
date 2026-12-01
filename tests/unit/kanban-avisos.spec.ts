import { chaveDoParabens, parabensDoJob } from "@/lib/kanban-avisos"
import { describe, it, expect } from "vitest"
import {
  destinatariosDoAviso, mensagemKanban, STATUS_COM_AVISO_KANBAN,
  AVISO_GESTOR_QUANDO_EXECUTOR_MEXE, type DadosAvisoKanban,
} from "@/lib/kanban-avisos"

// Base com todo mundo vazio: cada teste liga só o que está exercitando.
function base(over: Partial<DadosAvisoKanban> = {}): DadosAvisoKanban {
  return {
    statusNovo: "editando",
    codigo: "VOP-26-0001",
    titulo: "Vídeo institucional",
    telefoneVideomaker: null,
    telefoneEditor: null,
    telefonesExecutores: [],
    telefoneSolicitanteSistema: null,
    telefoneSolicitanteWhatsapp: null,
    telefonesGestores: [],
    telefonesSocial: [],
    autorTelefone: null,
    autorNome: "Alguém",
    autorEhGestor: false,
    ...over,
  }
}

const papeis = (d: ReturnType<typeof destinatariosDoAviso>) => d.map((x) => x.papel)
const fones = (d: ReturnType<typeof destinatariosDoAviso>) => d.map((x) => x.telefone)

describe("executor do Growth", () => {
  it("recebe aviso quando o card entra na fila dele", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "fila_edicao",
      telefonesExecutores: ["5531988887777"],
    }))
    expect(papeis(r)).toContain("executor")
    expect(r[0].mensagem).toContain("entrou na sua fila")
  })

  it("recebe aviso quando a demanda vai para execução", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "editando",
      telefonesExecutores: ["5531988887777"],
    }))
    expect(r.find((x) => x.papel === "executor")?.mensagem).toContain("em execução com você")
  })

  it("vários responsáveis recebem, um aviso cada", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "fila_edicao",
      telefonesExecutores: ["5531988887777", "5531977776666"],
    }))
    expect(r).toHaveLength(2)
    expect(new Set(fones(r)).size).toBe(2)
  })

  it("demanda de Growth sem videomaker nem editor ainda avisa alguém", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "editando",
      telefoneVideomaker: null,
      telefoneEditor: null,
      telefonesExecutores: ["5531988887777"],
    }))
    expect(r.length).toBeGreaterThan(0)
  })
})

describe("quem mexeu não recebe eco da própria ação", () => {
  it("executor que move o próprio card não se autoavisa", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "editando",
      telefonesExecutores: ["5531988887777"],
      autorTelefone: "5531988887777",
    }))
    expect(fones(r)).not.toContain("5531988887777")
  })

  it("reconhece o autor mesmo com formatação diferente do cadastro", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "editando",
      telefonesExecutores: ["5531988887777"],
      autorTelefone: "+55 (31) 98888-7777",
    }))
    expect(r).toHaveLength(0)
  })

  it("o 9º dígito não faz o autor virar outra pessoa", () => {
    // Cadastro com 13 dígitos, JID do WhatsApp com 12 — mesma pessoa.
    const r = destinatariosDoAviso(base({
      statusNovo: "editando",
      telefonesExecutores: ["5531988887777"],
      autorTelefone: "553188887777",
    }))
    expect(r).toHaveLength(0)
  })
})

describe("uma pessoa, uma mensagem", () => {
  it("quem é gestor e solicitante recebe só uma vez", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "edicao_finalizada",
      telefoneSolicitanteSistema: "5531955554444",
      telefonesGestores: ["5531955554444"],
    }))
    expect(r).toHaveLength(1)
    expect(r[0].papel).toBe("solicitante")   // quem pediu vence a gestão
  })

  it("solicitante do sistema e do WhatsApp no mesmo número não duplica", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "editando",
      telefoneSolicitanteSistema: "5531955554444",
      telefoneSolicitanteWhatsapp: "31955554444",
    }))
    expect(r).toHaveLength(1)
  })

  it("videomaker que também é o editor recebe só a mensagem de videomaker", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "aprovado",
      telefoneVideomaker: "5531988887777",
      telefoneEditor: "5531988887777",
    }))
    expect(r).toHaveLength(1)
    expect(r[0].papel).toBe("videomaker")
  })

  it("executor que também é responsável singular não recebe duas vezes", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "fila_edicao",
      telefonesExecutores: ["5531988887777", "5531988887777"],
    }))
    expect(r).toHaveLength(1)
  })
})

describe("gestão sabe quando o executor mexe", () => {
  // 26/11/2026 (Giovani, "tudo bem enxuto"): o andamento sai do WhatsApp da
  // gestão e fica no quadro e no resumo do fim do dia.
  it("executor começando o trabalho não manda WhatsApp à gestão (vai para o resumo)", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "editando",
      telefonesGestores: ["5531911112222"],
      autorNome: "Tatiane",
      autorEhGestor: false,
      autorTelefone: "5531988887777",
    }))
    expect(papeis(r)).not.toContain("gestor")
  })

  it("a gestão só é chamada quando o card pede ação dela", () => {
    const gestorRecebe = (statusNovo: string, linkAprovacao: string | null = null) =>
      papeis(destinatariosDoAviso(base({ statusNovo, linkAprovacao, telefonesGestores: ["5531911112222"], autorEhGestor: false, autorNome: "Tatiane" }))).includes("gestor")
    expect(gestorRecebe("videomaker_recusou")).toBe(true)
    expect(gestorRecebe("impedimento")).toBe(true)
    expect(gestorRecebe("revisao_pendente")).toBe(true)
    expect(gestorRecebe("revisao_pendente", "https://nuflow.space/aprovar/x")).toBe(false)
    for (const s of ["videomaker_aceitou", "brutos_enviados", "edicao_finalizada", "aprovado", "ajuste_solicitado", "fila_edicao", "editando", "postagem_pendente", "entregue_cliente"])
      expect(gestorRecebe(s), s).toBe(false)
  })

  it("gestor movendo card não vira anúncio para os outros gestores", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "editando",
      telefonesGestores: ["5531911112222"],
      autorEhGestor: true,
      autorTelefone: "5531900001111",
    }))
    expect(papeis(r)).not.toContain("gestor")
  })

  it("a mensagem própria do mapa tem prioridade sobre o aviso de execução", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "revisao_pendente",
      telefonesGestores: ["5531911112222"],
      autorEhGestor: false,
      autorNome: "Tatiane",
    }))
    expect(r.find((x) => x.papel === "gestor")?.mensagem).toContain("aguardando aprovação")
  })
})

describe("nada é enviado sem motivo", () => {
  it("status sem mensagem para ninguém não gera envio", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "captacao_realizada",
      telefonesExecutores: ["5531988887777"],
      telefoneSolicitanteSistema: "5531955554444",
      telefonesGestores: ["5531911112222"],
      autorEhGestor: true,
    }))
    expect(r).toHaveLength(0)
  })

  it("telefone vazio ou só pontuação é ignorado", () => {
    const r = destinatariosDoAviso(base({
      statusNovo: "fila_edicao",
      telefonesExecutores: ["", "   ", "()-"],
    }))
    expect(r).toHaveLength(0)
  })

  it("social só é avisado no status de postagem", () => {
    const semPostagem = destinatariosDoAviso(base({
      statusNovo: "editando",
      telefonesSocial: ["5531933332222"],
    }))
    expect(papeis(semPostagem)).not.toContain("social")

    const comPostagem = destinatariosDoAviso(base({
      statusNovo: "postagem_pendente",
      telefonesSocial: ["5531933332222"],
    }))
    expect(papeis(comPostagem)).toContain("social")
  })
})

describe("texto das mensagens", () => {
  it("identifica a demanda por título e código", () => {
    const m = mensagemKanban("editando", "VOP-26-0001", "Vídeo institucional", "executor")
    expect(m).toContain("Vídeo institucional (VOP-26-0001)")
  })

  it("link de aprovação só aparece quando é URL de verdade", () => {
    const comLink = mensagemKanban("revisao_pendente", "V-1", "T", "solicitante", "https://nuflow.space/a/xyz")
    expect(comLink).toContain("https://nuflow.space/a/xyz")
    // Observação escrita à mão não é link: sem link não há mensagem nenhuma
    // (ver o teste seguinte), então ela não tem por onde vazar.
    expect(mensagemKanban("revisao_pendente", "V-1", "T", "solicitante", "cliente pediu pressa")).toBeNull()
  })

  // Antes, sem link, saía "Acesse o sistema para aprovar ou pedir ajustes" — e
  // quem acessava não encontrava nada, porque não havia peça nem link. Anunciar
  // entrega que não existe gasta a confiança de quem pediu.
  it("sem nada para abrir, o solicitante NÃO é avisado de revisão", () => {
    expect(mensagemKanban("revisao_pendente", "V-1", "T", "solicitante")).toBeNull()
    expect(mensagemKanban("revisao_pendente", "V-1", "T", "solicitante", "cliente pediu pressa")).toBeNull()
  })

  it("mas o gestor é avisado do mesmo jeito — é ele quem precisa notar", () => {
    expect(mensagemKanban("revisao_pendente", "V-1", "T", "gestor")).toContain("aguardando aprovação")
  })

  it("o link explícito vence a observação — uma não apaga o outro", () => {
    // `extra` carrega observação E link, nessa ordem. Enquanto o link saía só
    // dali, escrever uma observação ao mover fazia o link sumir do aviso.
    const m = mensagemKanban(
      "revisao_pendente", "V-1", "T", "solicitante",
      "cliente pediu pressa", false, "https://nuflow.space/aprovar/tok"
    )
    expect(m).toContain("https://nuflow.space/aprovar/tok")
    expect(m).not.toContain("cliente pediu pressa")
  })

  it("Growth fala em arte; audiovisual fala em vídeo", () => {
    const link = "https://nuflow.space/aprovar/tok"
    const arte = mensagemKanban("revisao_pendente", "V-1", "T", "solicitante", undefined, true, link)
    const video = mensagemKanban("revisao_pendente", "V-1", "T", "solicitante", undefined, false, link)
    expect(arte).toContain("arte")
    expect(arte).not.toContain("vídeo")
    expect(video).toContain("vídeo")
  })

  it("o mesmo vale quando a edição termina", () => {
    const arte = mensagemKanban("edicao_finalizada", "V-1", "T", "solicitante", undefined, true)
    expect(arte).not.toContain("edição")
    expect(mensagemKanban("edicao_finalizada", "V-1", "T", "solicitante", undefined, false)).toContain("edição")
  })

  it("impedimento leva o motivo para quem executa", () => {
    const m = mensagemKanban("impedimento", "V-1", "T", "executor", "faltou o material do cliente")
    expect(m).toContain("faltou o material do cliente")
  })
})

describe("consistência do mapa (a classe de erro que já aconteceu)", () => {
  // Um aviso já foi escrito para "aguardando_aprovacao_cliente", status que
  // nunca existiu no enum: a chave não casava com nada e a mensagem com o link
  // de aprovação nunca era enviada. Sem erro, sem log, sem ninguém saber.
  it("todo status com aviso existe no enum do Prisma", async () => {
    const { StatusInterno } = await import("@prisma/client")
    const reais = new Set(Object.keys(StatusInterno))
    const fantasmas = STATUS_COM_AVISO_KANBAN.filter((s) => !reais.has(s))
    expect(fantasmas).toEqual([])
  })

  it("todo status declarado produz mensagem para pelo menos um papel", () => {
    const papeisTodos = ["videomaker", "solicitante", "gestor", "editor", "executor"] as const
    const mudos = STATUS_COM_AVISO_KANBAN.filter(
      (s) => !papeisTodos.some((p) => mensagemKanban(s, "V-1", "T", p))
    )
    expect(mudos).toEqual([])
  })

  it("os avisos de gestão apontam para status reais", async () => {
    const { StatusInterno } = await import("@prisma/client")
    const reais = new Set(Object.keys(StatusInterno))
    const fantasmas = Object.keys(AVISO_GESTOR_QUANDO_EXECUTOR_MEXE).filter((s) => !reais.has(s))
    expect(fantasmas).toEqual([])
  })

  it("cada coluna de trabalho do Growth avisa alguém", async () => {
    const { GROWTH_COLUNA_PARA_STATUS } = await import("@/lib/growth-kanban")
    // backlog e briefing ficam de fora de propósito: a demanda ainda não é de
    // ninguém, avisar ali seria ruído.
    const colunasDeTrabalho = ["para_fazer", "fazendo", "para_aprovacao", "programado", "finalizado", "impedimento"] as const

    const semAviso = colunasDeTrabalho.filter((coluna) => {
      const status = GROWTH_COLUNA_PARA_STATUS[coluna]
      const r = destinatariosDoAviso(base({
        statusNovo: status,
        telefonesExecutores: ["5531988887777"],
        telefoneSolicitanteSistema: "5531955554444",
        telefonesGestores: ["5531911112222"],
        telefonesSocial: ["5531933332222"],
        autorTelefone: "5531900009999",
        autorEhGestor: false,
      }))
      return r.length === 0
    })
    expect(semAviso).toEqual([])
  })
})

describe("variação de texto", () => {
  it("demandas diferentes recebem frases diferentes na aprovação", () => {
    const textos = ["V-1", "V-2", "V-3", "V-4", "V-5", "V-6", "V-7", "V-8"]
      .map((c) => mensagemKanban("aprovado", c, "T", "executor"))
    expect(new Set(textos).size).toBeGreaterThan(1)
  })

  it("a MESMA demanda no mesmo estado devolve sempre a mesma frase", () => {
    // Reenviar ou reprocessar não pode parecer um aviso novo.
    const a = mensagemKanban("aprovado", "VOP-26-0001", "Vídeo", "executor")
    const b = mensagemKanban("aprovado", "VOP-26-0001", "Vídeo", "executor")
    expect(a).toBe(b)
  })

  it("NÃO varia a mensagem de ação — o SIM/NÃO precisa ser reconhecível", () => {
    const textos = ["V-1", "V-2", "V-3", "V-4", "V-5", "V-6"]
      .map((c) => mensagemKanban("videomaker_notificado", c, "T", "videomaker"))
    expect(new Set(textos).size).toBe(textos.length ? 6 : 0)   // mudam só pelo código
    for (const t of textos) {
      expect(t).toContain("Responda *SIM*")
      expect(t).toContain("*NÃO*")
    }
  })

  it("NÃO varia impedimento — assunto sério, texto estável", () => {
    const a = mensagemKanban("impedimento", "V-1", "T", "executor", "motivo x")
    const b = mensagemKanban("impedimento", "V-9", "T", "executor", "motivo x")
    expect(a?.replace("V-1", "")).toBe(b?.replace("V-9", ""))
  })

  it("toda variante de celebração identifica a demanda", () => {
    for (const cod of ["A-1", "B-2", "C-3", "D-4", "E-5", "F-6", "G-7", "H-8"]) {
      expect(mensagemKanban("aprovado", cod, "Título", "executor")).toContain(cod)
      // postado e entregue_cliente: quem fez recebe o parabéns (parabensDoJob).
      expect(mensagemKanban("postado", cod, "Título", "executor")).toBeNull()
    }
  })
})

describe("dica de bem-estar", () => {
  it("é a mesma no mesmo dia e muda de um dia para o outro", async () => {
    const { dicaDoDia } = await import("@/lib/variacao")
    expect(dicaDoDia("2026-08-16")).toBe(dicaDoDia("2026-08-16"))
    const semana = ["2026-08-16","2026-08-17","2026-08-18","2026-08-19","2026-08-20"].map(dicaDoDia)
    expect(new Set(semana).size).toBeGreaterThan(1)
  })

  it("não entra em aviso operacional nenhum", async () => {
    const { TOTAL_DICAS } = await import("@/lib/variacao")
    expect(TOTAL_DICAS).toBeGreaterThan(0)
    for (const st of STATUS_COM_AVISO_KANBAN) {
      for (const p of ["videomaker","solicitante","gestor","editor","executor"] as const) {
        const m = mensagemKanban(st, "V-1", "T", p) ?? ""
        expect(m).not.toMatch(/Bebe água|alonga|Almoça|dorme/i)
      }
    }
  })
})

describe("parabéns de job finalizado", () => {
  const base = {
    statusNovo: "postado", codigo: "VOP-9", titulo: "Corte", telefoneVideomaker: "5511911110001", telefoneEditor: "5511911110002",
    telefonesExecutores: [] as string[], telefoneSolicitanteSistema: "5511911110003", telefoneSolicitanteWhatsapp: "5511911110005",
    telefonesGestores: ["5511911110004"], telefonesSocial: ["5511911110006"], autorTelefone: "5511911110002", autorNome: "Ana", autorEhGestor: false,
  }
  it("audiovisual postado: videomaker e editor, cada um com o seu personagem; quem mexeu também ganha", () => {
    const p = parabensDoJob(base)
    expect(p.map(x => [x.papel, x.arte])).toEqual([["videomaker", "parabens_polvo"], ["editor", "parabens_capivara"]])
    expect(p[0].mensagem).toBe("🏆 Parabéns! Corte (VOP-9) foi aprovado e está no ar. Obrigado pelo trabalho!")
  })
  it("quem pediu, cliente, gestão e social que não postou ficam de fora", () => {
    const tels = parabensDoJob(base).map(x => x.telefone)
    for (const t of ["5511911110003", "5511911110005", "5511911110004", "5511911110006"]) expect(tels).not.toContain(t)
  })
  it("social que marcou postado ganha o papagaio", () => {
    const p = parabensDoJob({ ...base, autorTelefone: "5511911110006", autorEhSocial: true })
    expect(p.at(-1)).toMatchObject({ papel: "social", arte: "parabens_papagaio" })
  })
  it("Growth: peça visual é camaleão, o resto é coelho; só na coluna final", () => {
    const g = { ...base, statusNovo: "entregue_cliente", telefoneVideomaker: null, telefoneEditor: null, telefonesExecutores: ["5511911110007"], isGrowth: true }
    expect(parabensDoJob({ ...g, tipoEntrega: "carrossel" })[0].arte).toBe("parabens_camaleao")
    expect(parabensDoJob({ ...g, tipoEntrega: "email_marketing" })[0].arte).toBe("parabens_coelho")
    expect(parabensDoJob({ ...g, tipoEntrega: "carrossel" })[0].mensagem).toContain("foi aprovado e entregue")
    for (const st of ["aprovado", "editando", "edicao_finalizada", "revisao_pendente"]) expect(parabensDoJob({ ...base, statusNovo: st })).toEqual([])
  })
  it("executor que também pediu, com outra pessoa finalizando: só o parabéns, nada do aviso de quem pediu", () => {
    const g = { ...base, statusNovo: "entregue_cliente", telefoneVideomaker: null, telefoneEditor: null, isGrowth: true, tipoEntrega: "carrossel",
      telefonesExecutores: ["5511911110003"], autorTelefone: "5511911110004", autorEhGestor: true }
    expect(destinatariosDoAviso(g).map((x) => x.telefone)).not.toContain("5511911110003")
    expect(parabensDoJob(g).map((x) => x.telefone)).toEqual(["5511911110003"])
    // Prova contrária: o solicitante que não executou continua recebendo o "foi finalizada e entregue".
    expect(destinatariosDoAviso(g).find((x) => x.telefone === "5511911110005")?.mensagem).toContain("foi finalizada e entregue")
    // E fora da coluna final, a mesma pessoa segue recebendo como executor.
    expect(destinatariosDoAviso({ ...g, statusNovo: "aprovado" }).find((x) => x.telefone === "5511911110003")?.papel).toBe("executor")
  })

  it("mesma pessoa em dois papéis recebe um parabéns só; chave sem data", () => {
    expect(parabensDoJob({ ...base, telefoneEditor: "551111110001" })).toHaveLength(1)
    expect(chaveDoParabens("d1", "+55 (11) 91111-0001")).toBe("parabens:d1:11110001")
  })
})
