import { beforeAll, afterAll, describe, it, expect, vi } from "vitest"
import { randomUUID } from "node:crypto"
import { NextRequest } from "next/server"
const { estado } = vi.hoisted(() => ({ estado: { sessao: null as null | { user: { id: string; organizacaoId: string; tipo: string } } } }))
vi.mock("@/lib/auth", () => ({ auth: async () => estado.sessao }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))
import { prismaBase as db } from "@/lib/prisma"
import { prismaAuth } from "@/lib/prisma-auth"
import { GET as resumo } from "@/app/api/resumo-semana/route"
import type { FichaDaSemana } from "@/lib/resumo-semana"

// Resumo da semana: entregues pela aprovação (producaoConcluidaEm) na semana de
// São Paulo, movimento pelo histórico, abertas e espera de agora, gravações
// externas pelo quadro de Gravações Externas — e só para a gestão.
const p = `rs-${randomUUID()}`, a = `${p}-a`, b = `${p}-b`
const gestora = `${p}-gestora`, vmUser = `${p}-vmuser`, vm = `${p}-vm`
const req = (q = "") => new NextRequest(`http://localhost/api/resumo-semana${q}`)
const sessao = (id: string, organizacaoId = a) => { estado.sessao = { user: { id, organizacaoId, tipo: "admin" } } }
const ficha = (r: { fichas: FichaDaSemana[] }, area: string) => r.fichas.find((f) => f.area === area)!
const t = (iso: string) => new Date(iso)

beforeAll(async () => {
  // Quarta, 16/12/2026, 15h em São Paulo. A semana passada é 07/12 a 13/12.
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(t("2026-12-16T18:00:00Z"))
  await db.organizacao.createMany({ data: [a, b].map((id) => ({ id, nome: id, slug: id })) })
  await db.usuario.createMany({ data: [
    { id: gestora, nome: "Gestora Ana", tipo: "admin", senhaHash: "teste" },
    { id: vmUser, nome: "Vítor Externo", tipo: "videomaker", senhaHash: "teste" },
  ] })
  await db.usuarioOrganizacao.createMany({ data: [
    { organizacaoId: a, usuarioId: gestora, papel: "gestor", areas: [] },
    { organizacaoId: a, usuarioId: vmUser, papel: "videomaker", areas: [] },
  ] })
  await db.videomaker.create({ data: { id: vm, nome: "Vera Externa" } })
  const base = { descricao: "Fixture", departamento: "teste", tipoVideo: "reels", cidade: "Teste", solicitanteId: gestora, organizacaoId: a }
  const cards: [string, Record<string, unknown>][] = [
    // Entregues da semana passada — o segundo no domingo 23h30 de Brasília (segunda em UTC).
    ["av-e1", { area: "audiovisual", statusVisivel: "finalizado", statusInterno: "entregue_cliente", producaoConcluidaEm: t("2026-12-08T15:00:00Z"), videomakerId: vm }],
    ["av-e2", { area: "audiovisual", statusVisivel: "para_postar", statusInterno: "aprovado", producaoConcluidaEm: t("2026-12-14T02:30:00Z") }],
    // Segunda 00h30 de Brasília: já é desta semana.
    ["av-e3", { area: "audiovisual", statusVisivel: "finalizado", statusInterno: "postado", producaoConcluidaEm: t("2026-12-14T03:30:00Z") }],
    // Semana anterior à passada.
    ["av-ant", { area: "audiovisual", statusVisivel: "finalizado", statusInterno: "postado", producaoConcluidaEm: t("2026-12-02T15:00:00Z") }],
    // Cancelado: não é trabalho aberto em coluna nenhuma.
    ["av-cancel", { area: "audiovisual", statusVisivel: "entrada", statusInterno: "encerrado" }],
    ["av-fila", { area: "audiovisual", statusVisivel: "entrada", statusInterno: "pedido_criado", createdAt: t("2026-12-09T15:00:00Z"), dataLimite: t("2026-12-10T00:00:00Z") }],
    ["av-rev", { area: "audiovisual", statusVisivel: "aprovacao", statusInterno: "revisao_pendente", dataLimite: t("2026-12-01T00:00:00Z") }],
    ["av-ajuste", { area: "audiovisual", statusVisivel: "aprovacao", statusInterno: "ajuste_solicitado" }],
    // Gravações externas (videomaker externo): uma feita na semana passada, uma agendada para sexta.
    ["job-feito", { area: "audiovisual", statusVisivel: "producao", statusInterno: "brutos_enviados", videomakerId: vm, tipoGravacao: "conteudo", dataCaptacao: t("2026-12-08T00:00:00Z") }],
    ["job-sexta", { area: "audiovisual", statusVisivel: "producao", statusInterno: "videomaker_aceitou", videomakerId: vm, tipoGravacao: "conteudo", dataCaptacao: t("2026-12-18T17:00:00Z") }],
    // Growth.
    ["g-e1", { area: "design", statusVisivel: "para_postar", statusInterno: "aprovado", producaoConcluidaEm: t("2026-12-10T15:00:00Z"), responsavelId: gestora }],
    ["g-fazendo", { area: "design", statusVisivel: "edicao", statusInterno: "editando", dataLimite: t("2026-12-01T00:00:00Z") }],
    ["g-aprovar", { area: "design", statusVisivel: "aprovacao", statusInterno: "revisao_pendente" }],
  ]
  for (const [s, extra] of cards) {
    const id = `${p}-${s}`
    await db.demanda.create({ data: { ...base, ...extra, id, codigo: id, titulo: `Título ${s}` } as never })
  }
  // Outra empresa: nada dela pode aparecer.
  await db.demanda.create({ data: { ...base, organizacaoId: b, id: `${p}-outra`, codigo: `${p}-outra`, titulo: "Outra", area: "audiovisual", statusVisivel: "finalizado", statusInterno: "postado", producaoConcluidaEm: t("2026-12-08T15:00:00Z") } })
  await db.historicoStatus.createMany({ data: [
    // Semana passada: Edição → Aprovação, e um pedido de ajuste (mesma coluna).
    { demandaId: `${p}-av-rev`, statusAnterior: "editando", statusNovo: "revisao_pendente", createdAt: t("2026-12-11T15:00:00Z") },
    { demandaId: `${p}-av-ajuste`, statusAnterior: "revisao_pendente", statusNovo: "ajuste_solicitado", createdAt: t("2026-12-09T15:00:00Z") },
    // Growth: Para fazer → Fazendo é coluna nova no Growth.
    { demandaId: `${p}-g-fazendo`, statusAnterior: "fila_edicao", statusNovo: "editando", createdAt: t("2026-12-12T15:00:00Z") },
    { demandaId: `${p}-g-aprovar`, statusAnterior: "editando", statusNovo: "revisao_pendente", createdAt: t("2026-12-15T15:00:00Z") },
    // Fora da semana passada.
    { demandaId: `${p}-av-fila`, statusAnterior: "pedido_criado", statusNovo: "planejamento", createdAt: t("2026-12-14T04:00:00Z") },
  ] })
})

afterAll(async () => {
  await db.organizacao.deleteMany({ where: { id: { in: [a, b] } } })
  await db.videomaker.deleteMany({ where: { id: vm } })
  await db.usuario.deleteMany({ where: { id: { in: [gestora, vmUser] } } })
  await Promise.all([db.$disconnect(), prismaAuth.$disconnect()])
  vi.useRealTimers()
})

describe("resumo da semana", () => {
  it("só a gestão vê: videomaker externo e quem não é da empresa recebem 403", async () => {
    sessao(vmUser)
    expect((await resumo(req())).status).toBe(403)
    sessao(gestora, b) // sem vínculo na empresa b
    expect((await resumo(req())).status).toBe(403)
    estado.sessao = null
    expect((await resumo(req())).status).toBe(401)
  })

  it("recusa semana futura e data inválida", async () => {
    sessao(gestora)
    expect((await resumo(req("?semana=2026-12-21"))).status).toBe(400)
    expect((await resumo(req("?semana=2026-02-30"))).status).toBe(400)
  })

  it("Audiovisual da semana passada: entregues, comparação, movimento, abertas, espera e gravações", async () => {
    sessao(gestora)
    const r = await (await resumo(req("?semana=2026-12-10"))).json()
    expect(r.semana).toEqual({ de: "2026-12-07", ate: "2026-12-13" })
    const av = ficha(r, "audiovisual")
    expect(av.emCurso).toBe(false)
    // e1 e e2 (domingo 23h30 em Brasília); e3 é desta semana; a outra empresa não entra.
    expect(av.entregues).toMatchObject({ total: 2, anterior: 1 })
    expect(av.listaEntregues.map((e) => e.codigo)).toEqual([`${p}-av-e2`, `${p}-av-e1`])
    expect(av.listaEntregues[1]).toMatchObject({ detalhe: "Vera Externa", href: `/demandas/${p}-av-e1` })
    // O ajuste volta o card da Aprovação para a Edição (#173): anda e conta como ajuste.
    expect(av.movimento).toEqual({ criadas: 1, andaram: 2, ajustes: 1 })
    // Mês e ano até o domingo 13/12: e1, e2 e o de 02/12; e3 (14/12) fica de fora.
    expect(av.acumulado).toEqual({
      mes: { de: "2026-12-01", ate: "2026-12-13", entregues: 3, criadas: 1 },
      ano: { de: "2026-01-01", ate: "2026-12-13", entregues: 3, criadas: 1 },
    })
    const col = Object.fromEntries(av.abertas.colunas.map((c) => [c.id, c.demandas]))
    expect(col).toEqual({ entrada: 1, producao: 2, edicao: 0, aprovacao: 2, para_postar: 1 })
    expect(av.abertas.total).toBe(6)
    // Prazo vencido só fora da aprovação: av-fila sim, av-rev não.
    expect(av.atrasadas).toBe(1)
    expect(av.aguardandoCliente).toMatchObject({ total: 1, mediaDias: 5 })
    expect(av.aguardandoCliente.maisAntigos[0]).toMatchObject({ codigo: `${p}-av-rev`, dias: 5, detalhe: "há 5 dias" })
    // Semana passada: só a feita; "próximas" só existe na semana em curso.
    expect(av.gravacoes).toMatchObject({ feitas: 1, proximas: null })
    expect(av.gravacoes!.lista.map((g) => [g.codigo, g.feita])).toEqual([[`${p}-job-feito`, true]])
  })

  it("Growth da semana passada, pelas colunas do Growth", async () => {
    sessao(gestora)
    const g = ficha(await (await resumo(req("?semana=2026-12-07"))).json(), "growth")
    expect(g.entregues).toMatchObject({ total: 1, anterior: 0 })
    expect(g.listaEntregues).toEqual([expect.objectContaining({ codigo: `${p}-g-e1`, detalhe: "Gestora Ana" })])
    expect(g.movimento).toEqual({ criadas: 0, andaram: 1, ajustes: 0 })
    expect(g.acumulado.mes).toMatchObject({ entregues: 1, criadas: 0 })
    const col = Object.fromEntries(g.abertas.colunas.map((c) => [c.id, c.demandas]))
    expect(col).toMatchObject({ fazendo: 1, para_aprovacao: 1, programado: 1 })
    expect(g.atrasadas).toBe(1)
    expect(g.aguardandoCliente).toMatchObject({ total: 1, mediaDias: 1 })
    expect(g.gravacoes).toBeNull()
  })

  it("esta semana: e3 entregue, comparado com a passada, e a gravação de sexta como próxima", async () => {
    sessao(gestora)
    const av = ficha(await (await resumo(req())).json(), "audiovisual")
    expect(av.emCurso).toBe(true)
    expect(av.entregues).toMatchObject({ total: 1, anterior: 2 })
    expect(av.acumulado.mes).toMatchObject({ de: "2026-12-01", ate: "2026-12-20", entregues: 4 })
    expect(av.gravacoes).toMatchObject({ feitas: 0, proximas: 1 })
    expect(av.gravacoes!.lista[0]).toMatchObject({ codigo: `${p}-job-sexta`, feita: false, href: `/jobs/${p}-job-sexta` })
    expect(av.gravacoes!.lista[0].detalhe).toContain("Sex, 18/12 · 14:00")
  })

  it("sem o módulo Growth, só a ficha do Audiovisual", async () => {
    sessao(gestora)
    await db.moduloOrganizacao.create({ data: { organizacaoId: a, modulo: "growth", ativo: false } })
    const r = await (await resumo(req())).json()
    expect(r.fichas.map((f: FichaDaSemana) => f.area)).toEqual(["audiovisual"])
    await db.moduloOrganizacao.deleteMany({ where: { organizacaoId: a } })
  })
})
