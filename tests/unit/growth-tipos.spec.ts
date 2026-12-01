import { describe, it, expect } from "vitest"
import { TIPOS_CONTEUDO, campoDescricaoDe } from "@/lib/growth-conteudo"
import {
  chaveDoNome, validarNome, montarListaTipos, tiposVisiveis, rotulosDosTipos, tipoConteudoProprio,
  type LinhaTipoGrowth,
} from "@/lib/growth-tipos"
import { rotuloDoTipo } from "@/lib/tipos-demanda"

const proprio = (chave: string, label: string, extra: Partial<LinhaTipoGrowth> = {}): LinhaTipoGrowth =>
  ({ chave, label, proprio: true, oculto: false, excluido: false, ...extra })
const escondido = (chave: string): LinhaTipoGrowth =>
  ({ chave, label: null, proprio: false, oculto: true, excluido: false })

describe("chave de tipo próprio", () => {
  it("é legível: o link do cliente mostra o nome quase igual", () => {
    expect(chaveDoNome("Revista Digital")).toBe("revista_digital")
    expect(chaveDoNome("  Vídeo   curto! ")).toBe("video_curto")
    expect(rotuloDoTipo(chaveDoNome("Revista Digital"))).toBe("Revista digital")
  })
})

describe("validarNome", () => {
  it("aceita nome novo", () => {
    expect(validarNome("Revista digital")).toBeNull()
  })

  it("recusa curto demais, só símbolo ou longo demais", () => {
    expect(validarNome("a")).toBe("curto")
    expect(validarNome("!!!")).toBe("curto")
    expect(validarNome("x".repeat(41))).toBe("longo")
  })

  it("recusa o que já existe no catálogo, por chave ou por nome", () => {
    expect(validarNome("Blog")).toBe("reservado")
    expect(validarNome("  landing   PAGE ")).toBe("reservado")
    expect(validarNome("Email Marketing")).toBe("reservado")
  })

  it("recusa o legado e o audiovisual — a mesma chave não pode significar duas coisas", () => {
    expect(validarNome("Story")).toBe("reservado")
    expect(validarNome("Material gráfico")).toBe("reservado")
    expect(validarNome("Reels")).toBe("reservado")
  })
})

describe("montarListaTipos", () => {
  it("sem nada da empresa, é o catálogo inteiro, visível, em ordem alfabética", () => {
    const lista = montarListaTipos([])
    expect(lista.map((t) => t.key).sort()).toEqual(TIPOS_CONTEUDO.map((t) => t.key).sort())
    expect(lista.every((t) => !t.oculto && !t.proprio)).toBe(true)
    const labels = lista.map((t) => t.label)
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b, "pt-BR")))
  })

  it("junta os próprios no lugar certo da ordem", () => {
    const lista = montarListaTipos([proprio("revista_digital", "Revista digital")])
    const i = lista.findIndex((t) => t.key === "revista_digital")
    expect(lista[i]).toMatchObject({ label: "Revista digital", proprio: true, oculto: false })
    expect(lista[i - 1].label.localeCompare("Revista digital", "pt-BR")).toBeLessThan(0)
  })

  it("escondido continua na lista completa (para Editar lista), mas não na de escolher", () => {
    const lista = montarListaTipos([escondido("atualizacao_drive"), proprio("revista", "Revista", { oculto: true })])
    expect(lista.find((t) => t.key === "atualizacao_drive")?.oculto).toBe(true)
    expect(lista.find((t) => t.key === "revista")?.oculto).toBe(true)
    const visiveis = tiposVisiveis(lista).map((t) => t.key)
    expect(visiveis).not.toContain("atualizacao_drive")
    expect(visiveis).not.toContain("revista")
    expect(visiveis).toContain("post")
  })

  it("excluído some da lista", () => {
    expect(montarListaTipos([proprio("revista", "Revista", { excluido: true })]).some((t) => t.key === "revista")).toBe(false)
  })

  it("tipo próprio com a chave de um do catálogo não duplica: o catálogo ganha", () => {
    const lista = montarListaTipos([proprio("blog", "Blog da empresa")])
    expect(lista.filter((t) => t.key === "blog")).toEqual([{ key: "blog", label: "Blog", proprio: false, oculto: false }])
  })
})

describe("rotulosDosTipos", () => {
  it("guarda o nome de todo tipo já usado — escondido e excluído inclusive", () => {
    const r = rotulosDosTipos([escondido("post"), proprio("revista", "Revista", { excluido: true })])
    expect(r.post).toBe("Post")
    expect(r.revista).toBe("Revista")
    expect(r.blog).toBe("Blog")
  })
})

describe("tipoConteudoProprio", () => {
  it("pergunta só a descrição padrão — o rodapé de arquivos é o de sempre", () => {
    const t = tipoConteudoProprio("revista", "Revista")
    expect(t.campos).toHaveLength(1)
    expect(campoDescricaoDe(t)?.label).toBe("Descrição / Direcionamento")
  })
})
