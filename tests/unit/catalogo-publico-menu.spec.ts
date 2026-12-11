import { afterEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"
import { linkDoCatalogoPublico } from "@/lib/acervo-videos"

const DONA = "cmabcdefghijklmnopqrstuv"
const OUTRA = "cmzyxwvutsrqponmlkjihgfe"
const TOKEN = "Kx9_rT2-vQ8wLm3nZp7yB4cD6fG1hJ0s"

afterEach(() => { vi.unstubAllEnvs() })

describe("item Catálogo de vídeos no menu", () => {
  it("membro interno da empresa dona recebe o caminho pronto", () => {
    vi.stubEnv("ACERVO_PUBLICO", `${DONA}:${TOKEN}`)
    for (const papel of ["admin", "gestor", "editor", "solicitante"]) {
      expect(linkDoCatalogoPublico({ organizacaoId: DONA, papel, areas: [] })).toBe(`/v/${TOKEN}`)
    }
    expect(linkDoCatalogoPublico({ organizacaoId: DONA, papel: "editor", areas: ["audiovisual", "growth"] })).toBe(`/v/${TOKEN}`)
    // Gestão vê o audiovisual mesmo marcada só em outra área, como no menu.
    expect(linkDoCatalogoPublico({ organizacaoId: DONA, papel: "gestor", areas: ["growth"] })).toBe(`/v/${TOKEN}`)
  })

  it("outra empresa não recebe nada, nem pedaço do token", () => {
    vi.stubEnv("ACERVO_PUBLICO", `${DONA}:${TOKEN}`)
    for (const papel of ["admin", "gestor", "editor", "solicitante"]) {
      const r = linkDoCatalogoPublico({ organizacaoId: OUTRA, papel, areas: [] })
      expect(r).toBeNull()
      expect(JSON.stringify({ catalogoPublico: r })).not.toContain(TOKEN.slice(0, 8))
    }
  })

  it("videomaker, sem papel na empresa ou fora do audiovisual: não vê", () => {
    vi.stubEnv("ACERVO_PUBLICO", `${DONA}:${TOKEN}`)
    expect(linkDoCatalogoPublico({ organizacaoId: DONA, papel: "videomaker", areas: [] })).toBeNull()
    expect(linkDoCatalogoPublico({ organizacaoId: DONA, papel: null, areas: [] })).toBeNull()
    expect(linkDoCatalogoPublico({ organizacaoId: DONA, papel: "editor", areas: ["growth"] })).toBeNull()
    expect(linkDoCatalogoPublico({ organizacaoId: null, papel: "admin", areas: [] })).toBeNull()
  })

  it("sem a variável, ou com ela inválida, o item não existe", () => {
    vi.stubEnv("ACERVO_PUBLICO", "")
    expect(linkDoCatalogoPublico({ organizacaoId: DONA, papel: "admin", areas: [] })).toBeNull()
    vi.stubEnv("ACERVO_PUBLICO", `${DONA}:curto`)
    expect(linkDoCatalogoPublico({ organizacaoId: DONA, papel: "admin", areas: [] })).toBeNull()
    vi.stubEnv("ACERVO_PUBLICO", `nao-e-id:${TOKEN}`)
    expect(linkDoCatalogoPublico({ organizacaoId: DONA, papel: "admin", areas: [] })).toBeNull()
  })

  it("o menu não traz o token escrito: só usa o que /api/me manda, e abre em aba nova", () => {
    const menu = readFileSync("src/components/layout/Sidebar.tsx", "utf8")
    expect(menu).not.toMatch(/ACERVO_PUBLICO/)
    expect(menu).toMatch(/me\?\.catalogoPublico/)
    expect(menu).toMatch(/target="_blank"\s+rel="noopener noreferrer"/)
    expect(menu).toContain("Catálogo de vídeos")
  })
})
