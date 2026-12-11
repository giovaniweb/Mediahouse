import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { NextRequest } from "next/server"

// Aprovado pelo cliente = produção concluída (Giovani, 10/12/2026). O gatilho
// do banco grava `producaoConcluidaEm` em qualquer caminho que leve o card a
// Para Postar; relatórios e a rotina de prazos passam a contar por ela; um
// ajuste depois da aprovação reabre a produção. Banco real, dados sintéticos.
const { estado } = vi.hoisted(() => ({
  estado: { sessao: null as null | { user: { id: string; organizacaoId: string; tipo: string; papel: string; name: string } } },
}))
vi.mock("@/lib/auth", () => ({ auth: async () => estado.sessao }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock("@/lib/notificar", () => ({ emSegundoPlano: vi.fn() }))

import { prismaBase as db } from "@/lib/prisma"
import { prismaAuth } from "@/lib/prisma-auth"
import { POST as responderPeloLink } from "@/app/api/aprovacao-video/[token]/route"
import { PATCH as mover } from "@/app/api/demandas/[id]/status/route"
import { GET as performanceEditor } from "@/app/api/editores/[id]/performance/route"
import { metricasOperacionais } from "@/lib/metricas-operacionais"
import { metricasRelatorio } from "@/lib/metricas-relatorio"
import { recorteMetricas } from "@/lib/metricas-recorte"
import { executarRotina } from "@/lib/automacoes-regras"

const p = `prodconc-${randomUUID().slice(0, 8)}`, org = `${p}-org`, u = `${p}-u`, editorId = `${p}-ed`
const ontem = () => new Date(Date.now() - 2 * 86400_000)
let seq = 0

async function card(dados: Record<string, unknown> = {}) {
  const id = `${p}-${++seq}`
  await db.demanda.create({ data: {
    id, organizacaoId: org, codigo: id, titulo: id, descricao: "sintético", cidade: "Teste", departamento: "teste", tipoVideo: "reels",
    area: "audiovisual", solicitanteId: u, editorId, statusInterno: "revisao_pendente", statusVisivel: "aprovacao",
    dataLimite: ontem(), linkFinal: `https://example.invalid/${id}.mp4`, ...dados,
  } })
  return id
}
async function responder(demandaId: string, acao: "aprovar" | "feedback") {
  const { token } = await db.aprovacaoVideo.create({ data: { demandaId, urlVideo: "https://example.invalid/v.mp4", status: "pendente" } })
  const res = await responderPeloLink(
    new NextRequest(`http://localhost/api/aprovacao-video/${token}`, { method: "POST", body: JSON.stringify({ acao, aprovadoPor: "Cliente", comentario: acao === "feedback" ? "Trocar a música" : undefined }) }),
    { params: Promise.resolve({ token }) },
  )
  expect(res.status).toBe(200)
}
const ler = (id: string) => db.demanda.findUniqueOrThrow({ where: { id } })
const moverPara = (id: string, statusInterno: string) => mover(
  new NextRequest(`http://localhost/api/demandas/${id}/status`, { method: "PATCH", body: JSON.stringify({ statusInterno }) }),
  { params: Promise.resolve({ id }) },
)

beforeAll(async () => {
  await db.organizacao.create({ data: { id: org, nome: p, slug: p } })
  await db.usuario.create({ data: { id: u, nome: "Admin", tipo: "admin", senhaHash: "sem-login" } })
  await db.usuarioOrganizacao.create({ data: { usuarioId: u, organizacaoId: org, papel: "admin", areas: [] } })
  await db.editor.create({ data: { id: editorId, nome: "Editor", especialidade: [], habilidades: [], redesSociais: [], areasAtuacao: [], equipamentos: [] } })
  await db.editorOrganizacao.create({ data: { editorId, organizacaoId: org } })
  estado.sessao = { user: { id: u, organizacaoId: org, tipo: "admin", papel: "admin", name: "Admin" } }
})

afterAll(async () => {
  const ids = (await db.demanda.findMany({ where: { organizacaoId: org }, select: { id: true } })).map((d) => d.id)
  await db.alertaIA.deleteMany({ where: { organizacaoId: org } })
  await db.saidaWhatsapp.deleteMany({ where: { organizacaoId: org } })
  await db.jobAutomacao.deleteMany({ where: { organizacaoId: org } })
  await db.agenteExecucao.deleteMany({ where: { organizacaoId: org } })
  await db.historicoStatus.deleteMany({ where: { demandaId: { in: ids } } })
  await db.aprovacaoVideo.deleteMany({ where: { demandaId: { in: ids } } })
  await db.demanda.deleteMany({ where: { organizacaoId: org } })
  await db.editorOrganizacao.deleteMany({ where: { editorId } })
  await db.editor.deleteMany({ where: { id: editorId } })
  await db.organizacao.delete({ where: { id: org } })
  await db.usuario.deleteMany({ where: { id: u } })
  await Promise.all([db.$disconnect(), prismaAuth.$disconnect()])
})

describe("aprovação do cliente conclui a produção", () => {
  it("aprovado pelo link: a produção conta como entregue na data da aprovação, com o card ainda para postar", async () => {
    const id = await card()
    const antes = Date.now()
    await responder(id, "aprovar")
    const d = await ler(id)
    expect(d).toMatchObject({ statusInterno: "aprovado", statusVisivel: "para_postar", finalizadaEm: null })
    expect(d.producaoConcluidaEm!.getTime()).toBeGreaterThanOrEqual(antes - 5_000)

    const mes = recorteMetricas(new URLSearchParams("periodo=mes"))
    const m = await metricasOperacionais(org, mes)
    expect(m.concluidas).toBe(1)
    expect(m.ativas).toBe(0)
    // Prazo de produção vencido ontem, mas aprovado: não é atraso.
    const r = await metricasRelatorio(org, mes, false)
    expect(r.demandas.emAtraso).toBe(0)
    expect(r.producao.onTimeRate).toBe(0)

    // Produtividade do editor: concluída na aprovação, não na postagem.
    const perf = await (await performanceEditor(new NextRequest(`http://localhost/api/editores/${editorId}/performance`), { params: Promise.resolve({ id: editorId }) })).json()
    expect(perf).toMatchObject({ totalDemandas: 1, concluidas: 1 })
  })

  it("postar depois, o tanto que for, não muda a data da produção", async () => {
    const id = await card()
    await responder(id, "aprovar")
    const aprovada = (await ler(id)).producaoConcluidaEm
    expect((await moverPara(id, "postagem_pendente")).status).toBe(200)
    expect((await moverPara(id, "postado")).status).toBe(200)
    const d = await ler(id)
    expect(d.statusVisivel).toBe("finalizado")
    expect(d.finalizadaEm).not.toBeNull()
    expect(d.producaoConcluidaEm).toEqual(aprovada)
  })

  it("ajuste pedido depois da aprovação reabre a produção; a nova aprovação grava a data nova", async () => {
    const id = await card()
    await responder(id, "aprovar")
    const primeira = (await ler(id)).producaoConcluidaEm!
    await responder(id, "feedback")
    expect(await ler(id)).toMatchObject({ statusInterno: "ajuste_solicitado", statusVisivel: "aprovacao", producaoConcluidaEm: null })
    // O histórico guarda a aprovação anterior.
    expect(await db.historicoStatus.count({ where: { demandaId: id, statusNovo: "aprovado" } })).toBe(1)
    await responder(id, "aprovar")
    const segunda = (await ler(id)).producaoConcluidaEm!
    expect(segunda.getTime()).toBeGreaterThan(primeira.getTime())
  })

  it("cancelada sem aprovação não vira entrega; aprovada e depois encerrada mantém a data", async () => {
    const semAprovar = await card({ statusInterno: "editando", statusVisivel: "edicao" })
    await db.demanda.update({ where: { id: semAprovar }, data: { statusInterno: "encerrado", statusVisivel: "finalizado" } })
    expect((await ler(semAprovar)).producaoConcluidaEm).toBeNull()

    const aprovada = await card()
    await responder(aprovada, "aprovar")
    const data = (await ler(aprovada)).producaoConcluidaEm
    await db.demanda.update({ where: { id: aprovada }, data: { statusInterno: "encerrado", statusVisivel: "finalizado" } })
    expect((await ler(aprovada)).producaoConcluidaEm).toEqual(data)
  })

  it("cancelada e depois reaberta como aprovada ou entregue: a data é gravada", async () => {
    const paraPostar = await card({ statusInterno: "editando", statusVisivel: "edicao" })
    await db.demanda.update({ where: { id: paraPostar }, data: { statusInterno: "encerrado", statusVisivel: "finalizado" } })
    expect((await ler(paraPostar)).producaoConcluidaEm).toBeNull()
    await db.demanda.update({ where: { id: paraPostar }, data: { statusInterno: "aprovado", statusVisivel: "para_postar" } })
    expect((await ler(paraPostar)).producaoConcluidaEm).not.toBeNull()

    // Reaberta sem mudar a coluna (os dois em Concluído).
    const entregue = await card({ statusInterno: "editando", statusVisivel: "edicao" })
    await db.demanda.update({ where: { id: entregue }, data: { statusInterno: "encerrado", statusVisivel: "finalizado" } })
    await db.demanda.update({ where: { id: entregue }, data: { statusInterno: "entregue_cliente" } })
    expect((await ler(entregue)).producaoConcluidaEm).not.toBeNull()
  })

  it("rotina de prazos: aprovado não cobra quem produz; em edição, cobra", async () => {
    await db.organizacao.update({ where: { id: org }, data: { ativo: true, ambienteTeste: false } })
    const aprovada = await card()
    await responder(aprovada, "aprovar")
    const emEdicao = await card({ statusInterno: "editando", statusVisivel: "edicao", updatedAt: new Date(Date.now() - 5 * 86400_000) })
    await executarRotina(org, "prazos")
    const alertas = await db.alertaIA.findMany({ where: { organizacaoId: org, chaveRegra: { not: null }, status: "ativo" }, select: { demandaId: true, tipoAlerta: true } })
    expect(alertas.filter((a) => a.demandaId === aprovada)).toEqual([])
    expect(alertas.filter((a) => a.demandaId === emEdicao).map((a) => a.tipoAlerta)).toContain("regra_prazo_vencido")
  })
})

describe("preenchimento dos cards já aprovados (migration)", () => {
  // O mesmo SQL que a migration roda, lido do arquivo.
  const sql = readFileSync(resolve(import.meta.dirname, "../../prisma/migrations/20261210000000_producao_concluida/migration.sql"), "utf8")
  const preenchimento = sql.slice(sql.indexOf("WITH ultima_volta"), sql.indexOf("data.em IS NOT NULL;") + "data.em IS NOT NULL;".length)

  it("usa a última aprovação depois da última volta à produção; sem histórico, finalizadaEm; cancelado sem aprovação fica vazio", async () => {
    const t = (dia: number) => new Date(`2026-11-${String(dia).padStart(2, "0")}T12:00:00Z`)
    const reaprovada = await card({ statusInterno: "postado", statusVisivel: "finalizado", finalizadaEm: t(20) })
    await db.historicoStatus.createMany({ data: [
      { demandaId: reaprovada, statusNovo: "revisao_pendente", origem: "manual", createdAt: t(1) },
      { demandaId: reaprovada, statusNovo: "aprovado", origem: "manual", createdAt: t(2) },
      { demandaId: reaprovada, statusNovo: "ajuste_solicitado", origem: "manual", createdAt: t(3) },
      { demandaId: reaprovada, statusNovo: "edicao_campos", origem: "manual", createdAt: t(4) },
      { demandaId: reaprovada, statusNovo: "aprovado", origem: "manual", createdAt: t(5) },
      { demandaId: reaprovada, statusNovo: "postado", origem: "manual", createdAt: t(20) },
    ] })
    const paraPostar = await card({ statusInterno: "postagem_pendente", statusVisivel: "para_postar" })
    await db.historicoStatus.createMany({ data: [
      { demandaId: paraPostar, statusNovo: "edicao_finalizada", origem: "manual", createdAt: t(6) },
      { demandaId: paraPostar, statusNovo: "postagem_pendente", origem: "manual", createdAt: t(7) },
    ] })
    const legado = await card({ statusInterno: "entregue_cliente", statusVisivel: "finalizado", finalizadaEm: t(8) })
    const cancelada = await card({ statusInterno: "encerrado", statusVisivel: "finalizado", finalizadaEm: t(9) })
    const semNada = await card({ statusInterno: "entregue_cliente", statusVisivel: "finalizado" })
    const emEdicao = await card({ statusInterno: "editando", statusVisivel: "edicao", finalizadaEm: t(10) })

    await db.$executeRawUnsafe(preenchimento)

    expect((await ler(reaprovada)).producaoConcluidaEm).toEqual(t(5))
    expect((await ler(paraPostar)).producaoConcluidaEm).toEqual(t(7))
    expect((await ler(legado)).producaoConcluidaEm).toEqual(t(8))
    expect((await ler(cancelada)).producaoConcluidaEm).toBeNull()
    expect((await ler(semNada)).producaoConcluidaEm).toBeNull()
    expect((await ler(emEdicao)).producaoConcluidaEm).toBeNull()
  })
})
