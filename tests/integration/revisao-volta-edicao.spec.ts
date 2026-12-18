import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import { NextRequest } from "next/server"

// A revisão do vídeo (Giovani, 16/12/2026): pedir ajuste devolve o card para a
// Edição num passo só, a versão reprovada sai das entregas sem ninguém apagar
// nada, o quadro mostra o selo com o resumo, e a versão nova chega a quem pediu
// dizendo que é a resposta ao ajuste. Banco real, dados sintéticos.
const { estado, agendados } = vi.hoisted(() => ({
  estado: { sessao: null as null | { user: { id: string; organizacaoId: string; tipo: string; papel: string; name: string } } },
  agendados: [] as string[],
}))
vi.mock("@/lib/auth", () => ({ auth: async () => estado.sessao }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock("@/lib/notificar", () => ({ emSegundoPlano: (_t: unknown, rotulo: string) => { agendados.push(rotulo) } }))

import { prismaBase as db } from "@/lib/prisma"
import { prismaAuth } from "@/lib/prisma-auth"
import { PRESETS } from "@/lib/permissoes"
import { POST as responderPorDentro } from "@/app/api/demandas/[id]/responder-entrega/route"
import { GET as lerDemanda } from "@/app/api/demandas/[id]/route"
import { GET as listar } from "@/app/api/demandas/route"
import { GET as meusPedidos } from "@/app/api/meus-pedidos/route"
import { POST as gerarAprovacao } from "@/app/api/aprovacao-video/route"
import { GET as lerPeloLink, POST as responderPeloLink } from "@/app/api/aprovacao-video/[token]/route"
import { PATCH as mudarStatusRota } from "@/app/api/demandas/[id]/status/route"

const p = `revisao-${randomUUID().slice(0, 8)}`, org = `${p}-org`
const pessoas = { solicitante: `${p}-sol`, editor: `${p}-ed`, gestor: `${p}-gestor`, designer: `${p}-des` }
const papelDe = { solicitante: "solicitante", editor: "editor", gestor: "gestor", designer: "designer" } as const
const editorId = `${p}-editor`, designerId = `${p}-designer`

function como(quem: keyof typeof pessoas) {
  const papel = papelDe[quem]
  estado.sessao = { user: { id: pessoas[quem], organizacaoId: org, tipo: papel, papel, name: quem } }
}
const params = (id: string) => ({ params: Promise.resolve({ id }) })
const video = (id: string, nome: string) => `/api/midia/org/${org}/videos/${id}/${nome}`

let seq = 0
/** Um card em aprovação com a versão 1 entregue como vídeo final. */
async function cardEmAprovacao(over: { area?: "audiovisual" | "design" } = {}) {
  const area = over.area ?? "audiovisual"
  const id = `${p}-${++seq}`
  const v1 = video(id, "v1.mp4")
  await db.demanda.create({ data: {
    id, organizacaoId: org, codigo: id, titulo: "Depoimento Dr. Teste", descricao: "Teste", cidade: "Teste",
    departamento: area === "design" ? "growth" : "audiovisual", tipoVideo: area === "design" ? "post_estatico" : "reels", area,
    solicitanteId: pessoas.solicitante, editorId: area === "design" ? null : editorId, designerId: area === "design" ? designerId : null,
    statusInterno: "revisao_pendente", statusVisivel: "aprovacao", linkFinal: v1, linkCliente: `https://nuflow.test/aprovar/${id}-v1`,
  } })
  // Um vídeo de antes (outra peça do mesmo card) e a versão 1 em aprovação.
  await db.arquivo.createMany({ data: [
    { id: `${id}-outro`, demandaId: id, tipoArquivo: "final", url: video(id, "teaser.mp4"), nomeArquivo: "teaser.mp4", sequencia: 1 },
    { id: `${id}-v1`, demandaId: id, tipoArquivo: "final", url: v1, nomeArquivo: "v1.mp4", sequencia: 2 },
    { id: `${id}-doc`, demandaId: id, tipoArquivo: "documento", url: `/api/midia/org/${org}/docs/${id}/roteiro.pdf`, nomeArquivo: "roteiro.pdf", sequencia: 1 },
  ] })
  const a = await db.aprovacaoVideo.create({ data: { demandaId: id, urlVideo: v1, status: "pendente", token: `${id}-v1` } })
  return { id, token: a.token, v1 }
}

const porDentro = (id: string, body: Record<string, unknown>) => responderPorDentro(
  new NextRequest(`http://localhost/api/demandas/${id}/responder-entrega`, { method: "POST", body: JSON.stringify(body) }), params(id))
const peloLink = (token: string, body: Record<string, unknown>) => responderPeloLink(
  new NextRequest(`http://localhost/api/aprovacao-video/${token}`, { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ token }) })
const lerLink = async (token: string) => (await lerPeloLink(
  new NextRequest(`http://localhost/api/aprovacao-video/${token}`), { params: Promise.resolve({ token }) })).json()
const novaVersao = (demandaId: string, urlVideo: string) => gerarAprovacao(
  new NextRequest("http://localhost/api/aprovacao-video", { method: "POST", body: JSON.stringify({ demandaId, urlVideo, expiresInDays: 30 }) }))
const mover = (id: string, statusInterno: string) => mudarStatusRota(
  new NextRequest(`http://localhost/api/demandas/${id}/status`, { method: "PATCH", body: JSON.stringify({ statusInterno, origem: "manual" }) }), params(id))

beforeAll(async () => {
  vi.stubEnv("NEXTAUTH_URL", "https://nuflow.test/")
  await db.organizacao.create({ data: { id: org, nome: p, slug: p } })
  for (const [quem, id] of Object.entries(pessoas) as [keyof typeof pessoas, string][]) {
    const papel = papelDe[quem]
    await db.usuario.create({ data: { id, nome: `Nome ${quem}`, email: `${id}@exemplo.test`, tipo: papel, senhaHash: "sem-login", telefone: `55319${String(Object.keys(pessoas).indexOf(quem)).padStart(8, "0")}` } })
    await db.usuarioOrganizacao.create({ data: { usuarioId: id, organizacaoId: org, papel, areas: papel === "designer" ? ["growth"] : ["audiovisual", "growth"] } })
    if (papel !== "gestor") await db.permissaoUsuario.create({ data: { usuarioId: id, organizacaoId: org, ...PRESETS[papel] } })
  }
  await db.editor.create({ data: { id: editorId, nome: "João Editor", usuarioId: pessoas.editor, telefone: "5531977770000",
    especialidade: [], habilidades: [], redesSociais: [], areasAtuacao: [], equipamentos: [] } })
  await db.editorOrganizacao.create({ data: { editorId, organizacaoId: org } })
  await db.designer.create({ data: { id: designerId, nome: "Dani", usuarioId: pessoas.designer } })
  await db.designerOrganizacao.create({ data: { organizacaoId: org, designerId } })
})

beforeEach(() => { agendados.length = 0; estado.sessao = null })

afterAll(async () => {
  const ids = (await db.demanda.findMany({ where: { organizacaoId: org }, select: { id: true } })).map((d) => d.id)
  await db.alertaIA.deleteMany({ where: { organizacaoId: org } })
  await db.historicoStatus.deleteMany({ where: { demandaId: { in: ids } } })
  await db.comentario.deleteMany({ where: { demandaId: { in: ids } } })
  await db.aprovacaoVideo.deleteMany({ where: { demandaId: { in: ids } } })
  await db.arquivo.deleteMany({ where: { demandaId: { in: ids } } })
  await db.demanda.deleteMany({ where: { organizacaoId: org } })
  await db.editorOrganizacao.deleteMany({ where: { editorId } })
  await db.editor.deleteMany({ where: { id: editorId } })
  await db.designerOrganizacao.deleteMany({ where: { designerId } })
  await db.designer.deleteMany({ where: { id: designerId } })
  await db.permissaoUsuario.deleteMany({ where: { organizacaoId: org } })
  await db.usuarioOrganizacao.deleteMany({ where: { organizacaoId: org } })
  await db.organizacao.delete({ where: { id: org } })
  await db.usuario.deleteMany({ where: { id: { in: Object.values(pessoas) } } })
  await Promise.all([db.$disconnect(), prismaAuth.$disconnect()])
})

describe("pedir ajuste devolve para a Edição, sem trabalho manual", () => {
  it("por dentro: o card vai para Edição, a versão reprovada sai das entregas e o resto fica", async () => {
    const { id, token, v1 } = await cardEmAprovacao()
    como("solicitante")
    expect((await porDentro(id, { acao: "feedback", token, comentario: "[0:05] trocar \"elle\" por \"ele\"" })).status).toBe(200)

    const d = await db.demanda.findUniqueOrThrow({ where: { id } })
    expect(d).toMatchObject({ statusInterno: "ajuste_solicitado", statusVisivel: "edicao", producaoConcluidaEm: null })
    // O vídeo final do card passa a ser o que sobrou; a v1 não é mais entrega.
    expect(d.linkFinal).toBe(video(id, "teaser.mp4"))
    const arquivos = await db.arquivo.findMany({ where: { demandaId: id }, select: { id: true }, orderBy: { id: "asc" } })
    expect(arquivos.map((a) => a.id)).toEqual([`${id}-doc`, `${id}-outro`])
    // A versão continua na aprovação dela, para o histórico e o "Comparar".
    expect(await db.aprovacaoVideo.findUniqueOrThrow({ where: { token } })).toMatchObject({ status: "feedback_solicitado", urlVideo: v1 })
    // O texto e a data ficam no histórico do card.
    const h = await db.historicoStatus.findFirstOrThrow({ where: { demandaId: id, statusNovo: "ajuste_solicitado" } })
    expect(h.observacao).toBe("Ajuste pedido por Nome solicitante: [0:05] trocar \"elle\" por \"ele\" — Voltou para Edição; a versão reprovada saiu das entregas (segue no histórico de versões).")
    // Sino (alerta) e WhatsApp do editor e da gestão.
    expect((await db.alertaIA.findFirstOrThrow({ where: { demandaId: id, tipoAlerta: "ajuste_solicitado" } })).mensagem).toContain("voltou para Edição")
    expect(agendados).toEqual(expect.arrayContaining(["wa-editor-aprovacao", "gestores-aprovacao"]))
  })

  it("pelo link do cliente: o mesmo caminho", async () => {
    const { id, token } = await cardEmAprovacao()
    expect((await peloLink(token, { acao: "feedback", aprovadoPor: "Carol", comentario: "Trocar a música" })).status).toBe(200)
    const d = await db.demanda.findUniqueOrThrow({ where: { id } })
    expect(d).toMatchObject({ statusInterno: "ajuste_solicitado", statusVisivel: "edicao" })
    expect(await db.arquivo.count({ where: { demandaId: id, id: `${id}-v1` } })).toBe(0)
  })

  it("Growth: a arte é um carrossel aprovado de uma vez, então nenhuma peça é apagada", async () => {
    const { id, token } = await cardEmAprovacao({ area: "design" })
    como("solicitante")
    expect((await porDentro(id, { acao: "feedback", token, comentario: "trocar a cor do título" })).status).toBe(200)
    expect(await db.arquivo.count({ where: { demandaId: id, tipoArquivo: "final" } })).toBe(2)
    const h = await db.historicoStatus.findFirstOrThrow({ where: { demandaId: id, statusNovo: "ajuste_solicitado" } })
    expect(h.observacao).toBe("Ajuste pedido por Nome solicitante: trocar a cor do título — Voltou para Edição.")
  })
})

describe("quem cuida do quadro vê o ajuste", () => {
  it("o card da lista traz o selo com o resumo, quem pediu e quando", async () => {
    const { id, token } = await cardEmAprovacao()
    como("solicitante")
    await porDentro(id, { acao: "feedback", token, comentario: "[0:05] trocar a legenda\nda segunda cena" })
    como("gestor")
    const { demandas } = await (await listar(new NextRequest("http://localhost/api/demandas?limit=200"))).json()
    const card = demandas.find((x: { id: string }) => x.id === id)
    expect(card.statusVisivel).toBe("edicao")
    expect(card.ajuste).toMatchObject({ resumo: "[0:05] trocar a legenda da segunda cena", pedidoPor: "Nome solicitante" })
    expect(card.aprovacoesVideo).toBeUndefined()
    // Card sem ajuste não ganha selo.
    const outro = await cardEmAprovacao()
    const lista2 = await (await listar(new NextRequest("http://localhost/api/demandas?limit=200"))).json()
    expect(lista2.demandas.find((x: { id: string }) => x.id === outro.id).ajuste).toBeNull()
  })

  it("a ficha devolve a última versão com o ajuste, para o bloco do topo", async () => {
    const { id, token } = await cardEmAprovacao()
    como("solicitante")
    await porDentro(id, { acao: "feedback", token, comentario: "tirar a logo" })
    como("gestor")
    const det = await (await lerDemanda(new NextRequest(`http://localhost/api/demandas/${id}`), params(id))).json()
    expect(det.demanda.statusVisivel).toBe("edicao")
    expect(det.ultimaEntrega).toMatchObject({ status: "feedback_solicitado", comentario: "tirar a logo", aprovadoPor: "Nome solicitante" })
  })
})

describe("a versão nova, para quem pediu", () => {
  it("o editor manda a nova sem apagar nada; o link diz versão 2 e o ajuste que ela responde", async () => {
    const { id, token } = await cardEmAprovacao()
    como("solicitante")
    await porDentro(id, { acao: "feedback", token, comentario: "trocar a música" })

    como("editor")
    const v2 = video(id, "v2.mp4")
    const r = await novaVersao(id, v2)
    expect(r.status).toBe(200)
    const { token: token2 } = await r.json()
    expect((await mover(id, "revisao_pendente")).status).toBe(200)
    expect(await db.demanda.findUniqueOrThrow({ where: { id } })).toMatchObject({ statusInterno: "revisao_pendente", statusVisivel: "aprovacao" })

    // Sino: a versão nova de um ajuste chega a quem acompanha o card.
    const alerta = await db.alertaIA.findFirstOrThrow({ where: { demandaId: id, tipoAlerta: "nova_versao_entrega" } })
    expect(alerta.mensagem).toContain("versão 2")
    expect(alerta.mensagem).toContain("trocar a música")
    // O ajuste em aberto some do sino quando a versão nova sai.
    expect(agendados).toContain("wa-link-aprovacao")

    estado.sessao = null
    const link = await lerLink(token2)
    expect(link.versao).toBe(2)
    expect(link.versaoAnterior).toMatchObject({ status: "feedback_solicitado", comentario: "trocar a música" })
    expect(link.versaoAnterior.updatedAt).toBeTruthy()
  })

  it("Meus Pedidos diz que é a versão nova com o ajuste, e antes disso que está em correção", async () => {
    const { id, token } = await cardEmAprovacao()
    como("solicitante")
    await porDentro(id, { acao: "feedback", token, comentario: "trocar a música" })
    let pedidos = (await (await meusPedidos()).json()).pedidos as { id: string; situacao: string }[]
    expect(pedidos.find((x) => x.id === id)?.situacao).toMatch(/^Ajuste pedido em \d{2}\/\d{2}, em correção$/)

    como("editor")
    await novaVersao(id, video(id, "v2.mp4"))
    await mover(id, "revisao_pendente")
    como("solicitante")
    pedidos = (await (await meusPedidos()).json()).pedidos
    expect(pedidos.find((x) => x.id === id)?.situacao).toBe("Nova versão com o seu ajuste: aprove ou peça outro ajuste")
  })

  it("a primeira entrega não ganha o alerta de versão nova", async () => {
    const id = `${p}-${++seq}`
    await db.demanda.create({ data: {
      id, organizacaoId: org, codigo: id, titulo: "Primeira", descricao: "T", cidade: "T", departamento: "audiovisual", tipoVideo: "reels",
      area: "audiovisual", solicitanteId: pessoas.solicitante, editorId, statusInterno: "editando", statusVisivel: "edicao",
    } })
    como("editor")
    expect((await novaVersao(id, video(id, "v1.mp4"))).status).toBe(200)
    expect(await db.alertaIA.count({ where: { demandaId: id, tipoAlerta: "nova_versao_entrega" } })).toBe(0)
  })
})
