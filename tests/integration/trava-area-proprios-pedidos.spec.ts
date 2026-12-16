import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import { NextRequest } from "next/server"

// Quem pediu sempre acha o próprio pedido (16/12/2026). O Paulo, da
// Contourline, atua só no Growth e pede vídeos ao Audiovisual; a trava de área
// escondia os 23 que ele pediu de todo quadro e lista, e o Alan, que editava um
// deles, não conseguia mostrá-lo para ajustar o roteiro. A trava continua
// valendo para os cards dos outros. Rotas reais, banco real; só a sessão é
// simulada.
const { estado } = vi.hoisted(() => ({
  estado: { sessao: null as null | { user: { id: string; organizacaoId: string; tipo: string; papel: string; name: string } } },
}))
vi.mock("@/lib/auth", () => ({ auth: async () => estado.sessao }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock("@/lib/notificar", () => ({ emSegundoPlano: () => {} }))

import { prismaBase as db } from "@/lib/prisma"
import { prismaAuth } from "@/lib/prisma-auth"
import { GET as listar } from "@/app/api/demandas/route"
import { GET as abrir } from "@/app/api/demandas/[id]/route"
import { oQueOUsuarioVe } from "@/lib/escopo-demanda"

const p = `trava-${randomUUID().slice(0, 8)}`, org = `${p}-org`
const pessoas = {
  admin: `${p}-admin`,
  growthTodas: `${p}-gt`,  // solicitante do Growth com "Ver todas" marcado (o caso do Paulo)
  growthSo: `${p}-gs`,     // solicitante do Growth sem registro: só os próprios
  audiovisual: `${p}-av`,  // editor só do audiovisual
}
const cards = {
  videoDoPaulo: `${p}-c1`,     // audiovisual, pedido pelo growthTodas, em edição
  videoDeOutro: `${p}-c2`,     // audiovisual, pedido pelo admin
  arteDeOutro: `${p}-c3`,      // design, pedido pelo admin
  videoDoGrowthSo: `${p}-c4`,  // audiovisual, pedido pelo growthSo, aguardando aprovação
  arteDoEditor: `${p}-c5`,     // design, pedido pelo editor do audiovisual
}

function como(id: string, papel: string) {
  estado.sessao = { user: { id, organizacaoId: org, tipo: papel, papel, name: id } }
}
const params = (id: string) => ({ params: Promise.resolve({ id }) })

async function idsNaLista(query = "") {
  const res = await listar(new NextRequest(`http://localhost/api/demandas?limit=200${query}`))
  expect(res.status).toBe(200)
  const { demandas } = await res.json() as { demandas: { id: string }[] }
  return new Set(demandas.map((d) => d.id).filter((id) => id.startsWith(p)))
}

beforeAll(async () => {
  await db.organizacao.create({ data: { id: org, nome: p, slug: p } })
  const vinculos: Record<keyof typeof pessoas, { papel: "admin" | "solicitante" | "editor"; areas: ("audiovisual" | "growth")[] }> = {
    admin: { papel: "admin", areas: ["audiovisual"] },
    growthTodas: { papel: "solicitante", areas: ["growth"] },
    growthSo: { papel: "solicitante", areas: ["growth"] },
    audiovisual: { papel: "editor", areas: ["audiovisual"] },
  }
  for (const [quem, id] of Object.entries(pessoas) as [keyof typeof pessoas, string][]) {
    const { papel, areas } = vinculos[quem]
    await db.usuario.create({ data: { id, nome: id, email: `${id}@exemplo.test`, tipo: papel, senhaHash: "sem-login" } })
    await db.usuarioOrganizacao.create({ data: { usuarioId: id, organizacaoId: org, areas, papel, categoria: "interna" } })
  }
  await db.permissaoUsuario.create({ data: { usuarioId: pessoas.growthTodas, organizacaoId: org, verDemandas: true, verTodasDemandas: true } })
  const base = { organizacaoId: org, descricao: "Roteiro do vídeo.", cidade: "Curitiba", tipoVideo: "reels", departamento: "audiovisual" }
  await db.demanda.createMany({ data: [
    { ...base, id: cards.videoDoPaulo, codigo: cards.videoDoPaulo, titulo: "HIPRO | De norte a sul", area: "audiovisual",
      statusVisivel: "edicao", statusInterno: "editando", solicitanteId: pessoas.growthTodas },
    { ...base, id: cards.videoDeOutro, codigo: cards.videoDeOutro, titulo: "Vídeo de outro", area: "audiovisual",
      statusVisivel: "producao", statusInterno: "planejamento", solicitanteId: pessoas.admin },
    { ...base, id: cards.arteDeOutro, codigo: cards.arteDeOutro, titulo: "Arte de outro", area: "design",
      statusVisivel: "entrada", statusInterno: "aguardando_triagem", solicitanteId: pessoas.admin },
    { ...base, id: cards.videoDoGrowthSo, codigo: cards.videoDoGrowthSo, titulo: "Vídeo em aprovação", area: "audiovisual",
      statusVisivel: "aprovacao", statusInterno: "revisao_pendente", solicitanteId: pessoas.growthSo },
    { ...base, id: cards.arteDoEditor, codigo: cards.arteDoEditor, titulo: "Arte que o editor pediu", area: "design",
      statusVisivel: "entrada", statusInterno: "aguardando_triagem", solicitanteId: pessoas.audiovisual },
  ] })
})

afterAll(async () => {
  await db.demanda.deleteMany({ where: { organizacaoId: org } })
  await db.permissaoUsuario.deleteMany({ where: { organizacaoId: org } })
  await db.organizacao.delete({ where: { id: org } })
  await db.usuario.deleteMany({ where: { id: { in: Object.values(pessoas) } } })
  await Promise.all([db.$disconnect(), prismaAuth.$disconnect()])
})

describe("a trava de área não esconde o que a pessoa pediu", () => {
  it("no quadro do Audiovisual, quem é do Growth vê o vídeo que pediu, e só ele", async () => {
    como(pessoas.growthTodas, "solicitante")
    expect(await idsNaLista("&area=audiovisual")).toEqual(new Set([cards.videoDoPaulo]))
  })

  it("no quadro do Growth, continua vendo a área inteira (tem 'Ver todas'), sem os vídeos de outros", async () => {
    como(pessoas.growthTodas, "solicitante")
    expect(await idsNaLista("&area=design")).toEqual(new Set([cards.arteDeOutro, cards.arteDoEditor]))
  })

  it("sem área pedida (histórico, busca), a área dela mais o que ela pediu", async () => {
    como(pessoas.growthTodas, "solicitante")
    expect(await idsNaLista()).toEqual(new Set([cards.videoDoPaulo, cards.arteDeOutro, cards.arteDoEditor]))
  })

  it("solicitante sem 'Ver todas' acha o próprio pedido aguardando aprovação na outra área, e nada mais", async () => {
    como(pessoas.growthSo, "solicitante")
    expect(await idsNaLista("&area=audiovisual")).toEqual(new Set([cards.videoDoGrowthSo]))
    expect(await idsNaLista("&area=design")).toEqual(new Set())
    expect((await abrir(new NextRequest(`http://localhost/api/demandas/${cards.videoDoGrowthSo}`), params(cards.videoDoGrowthSo))).status).toBe(200)
    expect((await abrir(new NextRequest(`http://localhost/api/demandas/${cards.videoDeOutro}`), params(cards.videoDeOutro))).status).toBe(404)
  })

  it("vale no sentido contrário: o editor do Audiovisual acha a arte que pediu ao Growth", async () => {
    como(pessoas.audiovisual, "editor")
    expect(await idsNaLista("&area=design")).toEqual(new Set([cards.arteDoEditor]))
    const av = await idsNaLista("&area=audiovisual")
    expect(av.has(cards.videoDoPaulo) && av.has(cards.videoDeOutro)).toBe(true)
  })

  it("o escopo do sino, do assistente e do resumo (oQueOUsuarioVe) segue a mesma regra", async () => {
    const ve = await oQueOUsuarioVe(pessoas.growthTodas, org, false)
    const ids = (await db.demanda.findMany({ where: { AND: [{ organizacaoId: org }, ve] }, select: { id: true } })).map((d) => d.id)
    expect(new Set(ids)).toEqual(new Set([cards.videoDoPaulo, cards.arteDeOutro, cards.arteDoEditor]))
  })
})
