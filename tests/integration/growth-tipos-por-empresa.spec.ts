import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import { NextRequest } from "next/server"

// Tipos de demanda do Growth por empresa (01/12/2026), com banco real: a
// gestão esconde tipos do catálogo e cria os próprios; quem não gere só
// escolhe; e nada disso atravessa para outra empresa — lá é 404.
const { sessao } = vi.hoisted(() => ({ sessao: { user: null as null | { id: string; organizacaoId: string; tipo: string; papel: string } } }))
vi.mock("@/lib/auth", () => ({ auth: async () => (sessao.user ? { user: sessao.user } : null) }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))

import { prismaBase as db } from "@/lib/prisma"
import { GET as listar, POST as criar } from "@/app/api/growth/tipos/route"
import { PATCH as mudar, DELETE as excluir } from "@/app/api/growth/tipos/[chave]/route"

const p = `gtipos-${randomUUID().slice(0, 8)}`
const orgA = `${p}-a`, orgB = `${p}-b`
const gente = {
  gestoraA: { id: `${p}-gestora-a`, org: orgA, papel: "gestor" },
  solicitanteA: { id: `${p}-solic-a`, org: orgA, papel: "solicitante" },
  gestoraB: { id: `${p}-gestora-b`, org: orgB, papel: "gestor" },
}
const entrar = (quem: keyof typeof gente) => {
  const g = gente[quem]
  sessao.user = { id: g.id, organizacaoId: g.org, tipo: g.papel, papel: g.papel }
}
type Lista = { tipos: { key: string; label: string; proprio: boolean; oculto: boolean }[]; rotulos: Record<string, string>; podeEditar: boolean }
const lerLista = async () => (await (await listar()).json()) as Lista
const req = (url: string, method: string, body?: unknown) =>
  new NextRequest(`http://localhost${url}`, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
const params = (chave: string) => ({ params: Promise.resolve({ chave }) })

beforeAll(async () => {
  for (const org of [orgA, orgB]) await db.organizacao.create({ data: { id: org, nome: org, slug: org } })
  for (const g of Object.values(gente)) {
    await db.usuario.create({ data: { id: g.id, nome: g.id, email: `${g.id}@${p}.test`, tipo: g.papel as "gestor", senhaHash: "sem-login" } })
    await db.usuarioOrganizacao.create({ data: { usuarioId: g.id, organizacaoId: g.org, papel: g.papel as "gestor", areas: ["growth"] } })
  }
})

afterAll(async () => {
  await db.eventoAuditoria.deleteMany({ where: { organizacaoId: { in: [orgA, orgB] } } })
  await db.tipoDemandaGrowth.deleteMany({ where: { organizacaoId: { in: [orgA, orgB] } } })
  await db.usuarioOrganizacao.deleteMany({ where: { organizacaoId: { in: [orgA, orgB] } } })
  await db.usuario.deleteMany({ where: { id: { in: Object.values(gente).map((g) => g.id) } } })
  await db.organizacao.deleteMany({ where: { id: { in: [orgA, orgB] } } })
})

describe("tipos de demanda do Growth por empresa", () => {
  it("sem nada configurado, a lista é o catálogo — com Blog", async () => {
    entrar("gestoraA")
    const l = await lerLista()
    expect(l.podeEditar).toBe(true)
    expect(l.tipos.map((t) => t.label)).toContain("Blog")
    expect(l.tipos.every((t) => !t.oculto)).toBe(true)
  })

  it("a gestão cria um tipo próprio e esconde um do catálogo", async () => {
    entrar("gestoraA")
    const r = await criar(req("/api/growth/tipos", "POST", { nome: "  Revista   digital " }))
    expect(r.status).toBe(201)
    expect((await r.json()).tipo).toMatchObject({ key: "revista_digital", label: "Revista digital", proprio: true })

    expect((await criar(req("/api/growth/tipos", "POST", { nome: "revista DIGITAL" }))).status).toBe(409)
    expect((await criar(req("/api/growth/tipos", "POST", { nome: "Blog" }))).status).toBe(409)
    expect((await criar(req("/api/growth/tipos", "POST", { nome: "x" }))).status).toBe(400)

    expect((await mudar(req("/api/growth/tipos/atualizacao_drive", "PATCH", { oculto: true }), params("atualizacao_drive"))).status).toBe(200)

    const l = await lerLista()
    expect(l.tipos.find((t) => t.key === "atualizacao_drive")?.oculto).toBe(true)
    expect(l.tipos.find((t) => t.key === "revista_digital")).toMatchObject({ proprio: true, oculto: false })
    const auditoria = await db.eventoAuditoria.count({ where: { organizacaoId: orgA, recurso: "tipo_demanda_growth" } })
    expect(auditoria).toBe(2)
  })

  it("quem não gere só escolhe: vê a lista sem os escondidos e não muda nada", async () => {
    entrar("solicitanteA")
    const l = await lerLista()
    expect(l.podeEditar).toBe(false)
    const chaves = l.tipos.map((t) => t.key)
    expect(chaves).toContain("revista_digital")
    expect(chaves).not.toContain("atualizacao_drive")
    // O rótulo do escondido segue disponível para cards antigos.
    expect(l.rotulos.atualizacao_drive).toBe("Atualização de drive")

    expect((await criar(req("/api/growth/tipos", "POST", { nome: "Outro tipo" }))).status).toBe(403)
    expect((await mudar(req("/api/growth/tipos/post", "PATCH", { oculto: true }), params("post"))).status).toBe(403)
    expect((await excluir(req("/api/growth/tipos/revista_digital", "DELETE"), params("revista_digital"))).status).toBe(403)
  })

  it("outra empresa não vê nem alcança: 404 no tipo da A, e o escondido da A não esconde na B", async () => {
    entrar("gestoraB")
    const l = await lerLista()
    expect(l.tipos.map((t) => t.key)).not.toContain("revista_digital")
    expect(l.tipos.find((t) => t.key === "atualizacao_drive")?.oculto).toBe(false)
    expect(l.rotulos.revista_digital).toBeUndefined()

    expect((await mudar(req("/api/growth/tipos/revista_digital", "PATCH", { oculto: true }), params("revista_digital"))).status).toBe(404)
    expect((await excluir(req("/api/growth/tipos/revista_digital", "DELETE"), params("revista_digital"))).status).toBe(404)
    const daA = await db.tipoDemandaGrowth.findFirst({ where: { organizacaoId: orgA, chave: "revista_digital" } })
    expect(daA).toMatchObject({ oculto: false, excluido: false })

    // O mesmo nome pode existir nas duas empresas.
    expect((await criar(req("/api/growth/tipos", "POST", { nome: "Revista digital" }))).status).toBe(201)
  })

  it("tipo do catálogo não se exclui, só se esconde", async () => {
    entrar("gestoraA")
    expect((await excluir(req("/api/growth/tipos/post", "DELETE"), params("post"))).status).toBe(400)
  })

  it("excluir tira da lista, mantém o nome no histórico, e recriar traz de volta", async () => {
    entrar("gestoraA")
    expect((await excluir(req("/api/growth/tipos/revista_digital", "DELETE"), params("revista_digital"))).status).toBe(200)
    let l = await lerLista()
    expect(l.tipos.map((t) => t.key)).not.toContain("revista_digital")
    expect(l.rotulos.revista_digital).toBe("Revista digital")
    expect((await excluir(req("/api/growth/tipos/revista_digital", "DELETE"), params("revista_digital"))).status).toBe(404)

    expect((await criar(req("/api/growth/tipos", "POST", { nome: "Revista Digital" }))).status).toBe(201)
    l = await lerLista()
    expect(l.tipos.find((t) => t.key === "revista_digital")).toMatchObject({ label: "Revista Digital", oculto: false })
    expect(await db.tipoDemandaGrowth.count({ where: { organizacaoId: orgA, chave: "revista_digital" } })).toBe(1)
  })
})
