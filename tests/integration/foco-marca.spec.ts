import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import { NextRequest } from "next/server"

// Equipamento | Institucional (16/12/2026) e o Duplicar que perdia a área.
// Rotas reais, banco real; só a sessão e os avisos são simulados.
const { estado } = vi.hoisted(() => ({
  estado: { sessao: null as null | { user: { id: string; organizacaoId: string; tipo: string; papel: string; name: string } } },
}))
vi.mock("@/lib/auth", () => ({ auth: async () => estado.sessao }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock("@/lib/notificar", () => ({ emSegundoPlano: () => {} }))

import { prismaBase as db } from "@/lib/prisma"
import { prismaAuth } from "@/lib/prisma-auth"
import { POST } from "@/app/api/demandas/route"
import { GET as LER, PUT } from "@/app/api/demandas/[id]/route"
import { POST as DUPLICAR } from "@/app/api/demandas/[id]/duplicate/route"
import { GET as MARCAS } from "@/app/api/marcas/route"

const p = `foco-marca-${randomUUID().slice(0, 8)}`
const org = `${p}-org`, outra = `${p}-outra`, gestor = `${p}-gestor`
const marca = `${p}-body-health`, marcaDaOutra = `${p}-marca-outra`, produto = `${p}-xerf`

const pedido = (extra: Record<string, unknown> = {}) => ({
  titulo: "Borboleta chegando em Paris", descricao: "Vídeo da marca para o congresso.",
  departamento: "audiovisual", tipoVideo: "outro", cidade: "N/A", prioridade: "normal",
  dataLimite: new Date(Date.now() + 10 * 86_400_000).toISOString(), ...extra,
})

const post = (body: Record<string, unknown>) =>
  POST(new NextRequest("http://localhost/api/demandas", { method: "POST", body: JSON.stringify(body) }))
const put = (id: string, body: Record<string, unknown>) =>
  PUT(new NextRequest(`http://localhost/api/demandas/${id}`, { method: "PUT", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) })

async function criar(body: Record<string, unknown>) {
  const res = await post(body)
  expect(res.status).toBe(201)
  return (await res.json()) as { id: string }
}

const naBase = (id: string) => db.demanda.findUniqueOrThrow({
  where: { id }, select: { area: true, foco: true, marcaId: true, tipoVideo: true, produtos: { select: { produtoId: true } } },
})

beforeAll(async () => {
  await db.organizacao.create({ data: { id: org, nome: p, slug: p } })
  await db.organizacao.create({ data: { id: outra, nome: `${p}-b`, slug: `${p}-b` } })
  await db.usuario.create({ data: { id: gestor, nome: gestor, tipo: "gestor", senhaHash: "sem-login" } })
  await db.usuarioOrganizacao.create({ data: { usuarioId: gestor, organizacaoId: org, papel: "gestor" } })
  await db.marca.create({ data: { id: marca, organizacaoId: org, nome: "Body Health" } })
  await db.marca.create({ data: { id: marcaDaOutra, organizacaoId: outra, nome: "Body Health" } })
  await db.produto.create({ data: { id: produto, organizacaoId: org, nome: "Xerf" } })
  estado.sessao = { user: { id: gestor, organizacaoId: org, tipo: "gestor", papel: "gestor", name: gestor } }
})

afterAll(async () => {
  const ids = (await db.demanda.findMany({ where: { organizacaoId: org }, select: { id: true } })).map((d) => d.id)
  await db.alertaIA.deleteMany({ where: { organizacaoId: org } })
  await db.historicoStatus.deleteMany({ where: { demandaId: { in: ids } } })
  await db.checklistItem.deleteMany({ where: { demandaId: { in: ids } } })
  await db.demanda.deleteMany({ where: { organizacaoId: org } })
  await db.produto.deleteMany({ where: { organizacaoId: org } })
  await db.marca.deleteMany({ where: { organizacaoId: { in: [org, outra] } } })
  await db.organizacao.deleteMany({ where: { id: { in: [org, outra] } } })
  await db.usuario.deleteMany({ where: { id: gestor } })
  await Promise.all([db.$disconnect(), prismaAuth.$disconnect()])
})

describe("criar demanda institucional", () => {
  it("grava o foco e a marca, sem equipamento", async () => {
    const d = await criar(pedido({ foco: "institucional", marcaId: marca, produtoIds: [] }))
    expect(await naBase(d.id)).toMatchObject({ foco: "institucional", marcaId: marca, produtos: [] })

    const res = await LER(new NextRequest(`http://localhost/api/demandas/${d.id}`), { params: Promise.resolve({ id: d.id }) })
    const { demanda } = await res.json() as { demanda: { marca: { nome: string } | null } }
    expect(demanda.marca?.nome).toBe("Body Health")
  })

  it("sem marca é recusado no campo marcaId", async () => {
    const res = await post(pedido({ foco: "institucional" }))
    expect(res.status).toBe(400)
    expect(JSON.stringify(await res.json())).toContain("marcaId")
  })

  it("marca de outra empresa é recusada", async () => {
    const res = await post(pedido({ foco: "institucional", marcaId: marcaDaOutra }))
    expect(res.status).toBe(400)
  })

  it("em equipamento a marca que sobrou da tela não é gravada", async () => {
    const d = await criar(pedido({ foco: "equipamento", marcaId: marca, produtoIds: [produto] }))
    expect(await naBase(d.id)).toMatchObject({ foco: "equipamento", marcaId: null, produtos: [{ produtoId: produto }] })
  })

  it("sem foco, como os pedidos de antes", async () => {
    const d = await criar(pedido({ produtoIds: [produto] }))
    expect(await naBase(d.id)).toMatchObject({ foco: null, marcaId: null })
  })
})

describe("trocar na ficha", () => {
  it("vira institucional com a marca e volta a equipamento limpando a marca", async () => {
    const d = await criar(pedido({ produtoIds: [produto] }))
    expect((await put(d.id, { foco: "institucional", marcaId: marca })).status).toBe(200)
    expect(await naBase(d.id)).toMatchObject({ foco: "institucional", marcaId: marca })
    expect((await put(d.id, { foco: "equipamento" })).status).toBe(200)
    expect(await naBase(d.id)).toMatchObject({ foco: "equipamento", marcaId: null })
  })

  it("institucional sem marca ou com marca de outra empresa não grava", async () => {
    const d = await criar(pedido())
    expect((await put(d.id, { foco: "institucional" })).status).toBe(400)
    expect((await put(d.id, { foco: "institucional", marcaId: marcaDaOutra })).status).toBe(400)
    expect(await naBase(d.id)).toMatchObject({ foco: null, marcaId: null })
  })
})

describe("duplicar", () => {
  it("a cópia de um card do Growth fica no Growth, com a marca", async () => {
    const original = await criar(pedido({
      area: "design", departamento: "growth", tipoVideo: "post", cidade: "Remoto",
      foco: "institucional", marcaId: marca,
    }))
    const res = await DUPLICAR(new NextRequest("http://localhost/api/demandas/x/duplicate", { method: "POST" }), {
      params: Promise.resolve({ id: original.id }),
    })
    expect(res.status).toBe(201)
    const { demanda } = await res.json() as { demanda: { id: string } }
    expect(await naBase(demanda.id)).toMatchObject({ area: "design", tipoVideo: "post", foco: "institucional", marcaId: marca })
  })
})

describe("cadastro de marcas", () => {
  it("GET /api/marcas lista só as da empresa da sessão", async () => {
    const lista = await (await MARCAS()).json() as { id: string; nome: string }[]
    expect(lista).toEqual([{ id: marca, nome: "Body Health", pastaDrive: null }])
  })

  it("a migration semeia na Contourline as 7 marcas do Partnerzone", async () => {
    const contourline = await db.organizacao.findUnique({ where: { id: "cmqfalbho0000u5gs46ok6e72" }, select: { id: true } })
    if (!contourline) return // banco de teste sem a Contourline: a migration não semeia
    const nomes = (await db.marca.findMany({ where: { organizacaoId: contourline.id }, orderBy: { nome: "asc" } })).map((m) => m.nome)
    expect(nomes).toEqual(["Body Health", "Contourline", "Cynosure · Lutronic", "Innove", "Longiva", "Lumenis", "Visbody"])
  })
})
