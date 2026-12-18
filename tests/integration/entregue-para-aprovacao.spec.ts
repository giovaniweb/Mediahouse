import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { NextRequest } from "next/server"

// Entregue, aguardando aprovação (Giovani, 16/12/2026): quando a peça vai para
// aprovar, a parte de quem produz acabou. O gatilho grava
// `entregueParaAprovacaoEm`; carga, prazos e produtividade do editor e do
// videomaker contam por ela; ajuste pedido reabre. Banco real, dados sintéticos.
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
import { GET as listarEditores } from "@/app/api/editores/route"
import { metricasOperacionais } from "@/lib/metricas-operacionais"
import { recorteMetricas } from "@/lib/metricas-recorte"
import { executarRotina } from "@/lib/automacoes-regras"

const p = `entrapr-${randomUUID().slice(0, 8)}`, org = `${p}-org`, u = `${p}-u`, editorId = `${p}-ed`
const ontem = () => new Date(Date.now() - 2 * 86400_000)
let seq = 0

async function card(dados: Record<string, unknown> = {}) {
  const id = `${p}-${++seq}`
  await db.demanda.create({ data: {
    id, organizacaoId: org, codigo: id, titulo: id, descricao: "sintético", cidade: "Teste", departamento: "teste", tipoVideo: "reels",
    area: "audiovisual", solicitanteId: u, editorId, statusInterno: "editando", statusVisivel: "edicao",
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
const moverPara = async (id: string, statusInterno: string) => {
  const res = await mover(
    new NextRequest(`http://localhost/api/demandas/${id}/status`, { method: "PATCH", body: JSON.stringify({ statusInterno }) }),
    { params: Promise.resolve({ id }) },
  )
  expect(res.status).toBe(200)
}
const desempenho = async () => (await performanceEditor(new NextRequest(`http://localhost/api/editores/${editorId}/performance`), { params: Promise.resolve({ id: editorId }) })).json()
const doEditor = async () => {
  const { editores } = await (await listarEditores(new NextRequest("http://localhost/api/editores"))).json()
  return editores.find((e: { id: string }) => e.id === editorId)
}
async function limparCards() {
  const ids = (await db.demanda.findMany({ where: { organizacaoId: org }, select: { id: true } })).map((d) => d.id)
  await db.alertaIA.deleteMany({ where: { organizacaoId: org } })
  await db.saidaWhatsapp.deleteMany({ where: { organizacaoId: org } })
  await db.historicoStatus.deleteMany({ where: { demandaId: { in: ids } } })
  await db.aprovacaoVideo.deleteMany({ where: { demandaId: { in: ids } } })
  await db.demanda.deleteMany({ where: { organizacaoId: org } })
}

beforeAll(async () => {
  await db.organizacao.create({ data: { id: org, nome: p, slug: p } })
  await db.usuario.create({ data: { id: u, nome: "Admin", tipo: "admin", senhaHash: "sem-login" } })
  await db.usuarioOrganizacao.create({ data: { usuarioId: u, organizacaoId: org, papel: "admin", areas: [] } })
  await db.editor.create({ data: { id: editorId, nome: "Editor", especialidade: [], habilidades: [], redesSociais: [], areasAtuacao: [], equipamentos: [] } })
  await db.editorOrganizacao.create({ data: { editorId, organizacaoId: org } })
  estado.sessao = { user: { id: u, organizacaoId: org, tipo: "admin", papel: "admin", name: "Admin" } }
})

afterAll(async () => {
  await limparCards()
  await db.jobAutomacao.deleteMany({ where: { organizacaoId: org } })
  await db.agenteExecucao.deleteMany({ where: { organizacaoId: org } })
  await db.editorOrganizacao.deleteMany({ where: { editorId } })
  await db.editor.deleteMany({ where: { id: editorId } })
  await db.organizacao.delete({ where: { id: org } })
  await db.usuario.deleteMany({ where: { id: u } })
  await Promise.all([db.$disconnect(), prismaAuth.$disconnect()])
})

describe("entregue, aguardando aprovação", () => {
  it("enviar para aprovar grava a entrega: sai da carga do editor e entra na produtividade como aguardando", async () => {
    await limparCards()
    const id = await card()
    const aberto = await card()
    expect((await doEditor())._count.demandas).toBe(2)

    const antes = Date.now()
    await moverPara(id, "edicao_finalizada")
    await moverPara(id, "revisao_pendente")
    const d = await ler(id)
    expect(d).toMatchObject({ statusVisivel: "aprovacao", producaoConcluidaEm: null })
    expect(d.entregueParaAprovacaoEm!.getTime()).toBeGreaterThanOrEqual(antes - 5_000)
    // A data é a primeira entrega: andar de "edição finalizada" para "revisão pendente" não muda.
    expect((await ler(id)).entregueParaAprovacaoEm).toEqual(d.entregueParaAprovacaoEm)

    const ed = await doEditor()
    expect(ed._count.demandas).toBe(1)
    expect(ed.demandas.map((x: { id: string }) => x.id)).toEqual([aberto])
    expect(ed.aguardandoAprovacao).toBe(1)
    expect(await desempenho()).toMatchObject({ totalDemandas: 2, concluidas: 1, aprovadas: 0, aguardandoAprovacao: 1 })

    // O relatório do departamento continua pela aprovação do cliente.
    expect((await metricasOperacionais(org, recorteMetricas(new URLSearchParams("periodo=mes")))).concluidas).toBe(0)
  })

  it("aprovação do cliente mantém a data da entrega e grava a da aprovação; conta como Aprovado", async () => {
    await limparCards()
    const id = await card()
    await moverPara(id, "edicao_finalizada")
    const entregue = (await ler(id)).entregueParaAprovacaoEm
    await responder(id, "aprovar")
    const d = await ler(id)
    expect(d.entregueParaAprovacaoEm).toEqual(entregue)
    expect(d.producaoConcluidaEm).not.toBeNull()
    expect(await desempenho()).toMatchObject({ concluidas: 1, aprovadas: 1, aguardandoAprovacao: 0 })
  })

  it("ajuste pedido reabre: volta para a carga do editor; a entrega seguinte grava a data nova", async () => {
    await limparCards()
    const id = await card()
    await moverPara(id, "edicao_finalizada")
    await moverPara(id, "revisao_pendente")
    const primeira = (await ler(id)).entregueParaAprovacaoEm!
    await responder(id, "feedback")
    expect(await ler(id)).toMatchObject({ statusInterno: "ajuste_solicitado", entregueParaAprovacaoEm: null })
    expect((await doEditor())._count.demandas).toBe(1)
    expect(await desempenho()).toMatchObject({ concluidas: 0, aguardandoAprovacao: 0 })

    await new Promise((r) => setTimeout(r, 20))
    await moverPara(id, "editando")
    await moverPara(id, "edicao_finalizada")
    expect((await ler(id)).entregueParaAprovacaoEm!.getTime()).toBeGreaterThan(primeira.getTime())
  })

  it("impedimento mantém; cancelado sem aprovação limpa; cancelado depois de aprovado mantém", async () => {
    await limparCards()
    const imp = await card({ statusInterno: "revisao_pendente", statusVisivel: "aprovacao" })
    await db.demanda.update({ where: { id: imp }, data: { statusInterno: "edicao_finalizada" } })
    await db.demanda.update({ where: { id: imp }, data: { statusInterno: "revisao_pendente" } })
    const data = (await ler(imp)).entregueParaAprovacaoEm
    expect(data).not.toBeNull()
    await db.demanda.update({ where: { id: imp }, data: { statusInterno: "impedimento" } })
    expect((await ler(imp)).entregueParaAprovacaoEm).toEqual(data)
    await db.demanda.update({ where: { id: imp }, data: { statusInterno: "encerrado", statusVisivel: "finalizado" } })
    expect((await ler(imp)).entregueParaAprovacaoEm).toBeNull()

    const aprovada = await card()
    await db.demanda.update({ where: { id: aprovada }, data: { statusInterno: "revisao_pendente", statusVisivel: "aprovacao" } })
    await db.demanda.update({ where: { id: aprovada }, data: { statusInterno: "aprovado", statusVisivel: "para_postar" } })
    const antes = await ler(aprovada)
    await db.demanda.update({ where: { id: aprovada }, data: { statusInterno: "encerrado", statusVisivel: "finalizado" } })
    expect((await ler(aprovada)).entregueParaAprovacaoEm).toEqual(antes.entregueParaAprovacaoEm)
  })

  it("rotina de prazos: aguardando aprovação não cobra quem produz (o alerta antigo se resolve); em edição, cobra", async () => {
    await limparCards()
    await db.organizacao.update({ where: { id: org }, data: { ativo: true, ambienteTeste: false } })
    const aguardando = await card({ statusInterno: "revisao_pendente", statusVisivel: "aprovacao", updatedAt: new Date(Date.now() - 5 * 86400_000) })
    await db.alertaIA.create({ data: { organizacaoId: org, demandaId: aguardando, chaveRegra: `v1:${aguardando}:sem_movimento`, tipoAlerta: "regra_sem_movimento", mensagem: "x", severidade: "aviso" } })
    const emEdicao = await card({ updatedAt: new Date(Date.now() - 5 * 86400_000) })
    await executarRotina(org, "prazos")
    const alertas = await db.alertaIA.findMany({ where: { organizacaoId: org, chaveRegra: { not: null }, status: "ativo" }, select: { demandaId: true, tipoAlerta: true } })
    expect(alertas.filter((a) => a.demandaId === aguardando)).toEqual([])
    expect(alertas.filter((a) => a.demandaId === emEdicao).map((a) => a.tipoAlerta)).toContain("regra_prazo_vencido")
  })

  it("card antigo em Concluído sem data nenhuma conta como Aprovado na produtividade; cancelado não", async () => {
    await limparCards()
    await card({ statusInterno: "entregue_cliente", statusVisivel: "finalizado" })
    await card({ statusInterno: "encerrado", statusVisivel: "finalizado" })
    expect(await desempenho()).toMatchObject({ totalDemandas: 2, concluidas: 1, aprovadas: 1, aguardandoAprovacao: 0, taxaConclusao: 50 })
  })
})

describe("preenchimento pelo histórico (migration)", () => {
  const sql = readFileSync(resolve(import.meta.dirname, "../../prisma/migrations/20261216000000_entregue_para_aprovacao/migration.sql"), "utf8")
  const preenchimento = sql.slice(sql.indexOf("WITH ultima_volta"), sql.indexOf("data.em IS NOT NULL;") + "data.em IS NOT NULL;".length)

  it("primeira entrega depois da última volta; sem histórico, a aprovação ou a finalização; nada inventado", async () => {
    await limparCards()
    const t = (dia: number) => new Date(`2026-11-${String(dia).padStart(2, "0")}T12:00:00Z`)
    // Sem gatilho de UPDATE: os cards nascem no status (INSERT) e a data fica vazia até o preenchimento.
    const reentregue = await card({ statusInterno: "postado", statusVisivel: "finalizado", finalizadaEm: t(20), producaoConcluidaEm: t(6) })
    await db.historicoStatus.createMany({ data: [
      { demandaId: reentregue, statusNovo: "revisao_pendente", origem: "manual", createdAt: t(1) },
      { demandaId: reentregue, statusNovo: "ajuste_solicitado", origem: "manual", createdAt: t(2) },
      { demandaId: reentregue, statusNovo: "editando", origem: "manual", createdAt: t(3) },
      { demandaId: reentregue, statusNovo: "edicao_finalizada", origem: "manual", createdAt: t(4) },
      { demandaId: reentregue, statusNovo: "revisao_pendente", origem: "manual", createdAt: t(5) },
      { demandaId: reentregue, statusNovo: "aprovado", origem: "manual", createdAt: t(6) },
      { demandaId: reentregue, statusNovo: "postado", origem: "manual", createdAt: t(20) },
    ] })
    const aguardando = await card({ statusInterno: "revisao_pendente", statusVisivel: "aprovacao" })
    await db.historicoStatus.create({ data: { demandaId: aguardando, statusNovo: "revisao_pendente", origem: "manual", createdAt: t(7) } })
    const soAprovacao = await card({ statusInterno: "aprovado", statusVisivel: "para_postar", producaoConcluidaEm: t(8) })
    const legado = await card({ statusInterno: "entregue_cliente", statusVisivel: "finalizado", finalizadaEm: t(9) })
    const semNada = await card({ statusInterno: "entregue_cliente", statusVisivel: "finalizado" })
    const cancelada = await card({ statusInterno: "encerrado", statusVisivel: "finalizado", finalizadaEm: t(10) })
    const emAjuste = await card({ statusInterno: "ajuste_solicitado", statusVisivel: "aprovacao" })
    await db.historicoStatus.create({ data: { demandaId: emAjuste, statusNovo: "revisao_pendente", origem: "manual", createdAt: t(11) } })

    await db.$executeRawUnsafe(preenchimento)

    expect((await ler(reentregue)).entregueParaAprovacaoEm).toEqual(t(4))
    expect((await ler(aguardando)).entregueParaAprovacaoEm).toEqual(t(7))
    expect((await ler(soAprovacao)).entregueParaAprovacaoEm).toEqual(t(8))
    expect((await ler(legado)).entregueParaAprovacaoEm).toEqual(t(9))
    expect((await ler(semNada)).entregueParaAprovacaoEm).toBeNull()
    expect((await ler(cancelada)).entregueParaAprovacaoEm).toBeNull()
    expect((await ler(emAjuste)).entregueParaAprovacaoEm).toBeNull()
  })
})
