import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import { NextRequest } from "next/server"
const { estado } = vi.hoisted(() => ({ estado: { sessao: null as null | { user: { id: string; organizacaoId: string; tipo: string } } } }))
vi.mock("@/lib/auth", () => ({ auth: async () => estado.sessao }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))
import { prismaBase as db } from "@/lib/prisma"
import { prismaAuth } from "@/lib/prisma-auth"
import { emitirConvite, responderConvite } from "@/lib/convites"
import { EVENTO_EDICAO } from "@/lib/status"
import { GET, POST } from "@/app/api/jobs/[id]/transferir/route"
import { POST as CONVERTER } from "@/app/api/jobs/[id]/converter/route"
import { whereDoQuadro } from "@/lib/quadro-do-card-server"
import { hashTelefone } from "@/lib/whatsapp-outbox"

// Job criado por engano volta para Demandas: rota real, banco real; só a sessão é simulada.
const p = `transf-${randomUUID().slice(0, 8)}`, org = `${p}-org`
const admin = `${p}-admin`, gestor = `${p}-gestor`, lider = `${p}-lider`, vm = `${p}-vm`
// Como o videomaker do VOP-26-0098: interno no cadastro global, externo nesta empresa.
const vmVop = `${p}-vm-vop`, vmInterno = `${p}-vm-int`, editor = `${p}-ed`
const converter = (id: string, body: unknown) => CONVERTER(
  new NextRequest("http://localhost/api/jobs/x/converter", { method: "POST", body: JSON.stringify(body) }), ctx(id))
// O quadro em que o card aparece: a MESMA consulta que /api/demandas usa.
const quadro = async (id: string) =>
  (await db.demanda.count({ where: { AND: [{ id }, whereDoQuadro("jobs", org)] } })) ? "jobs" : "demandas"
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const corpo = (body: unknown) => new NextRequest("http://localhost/api/jobs/x/transferir", { method: "POST", body: JSON.stringify(body) })
const transferir = (id: string, body: unknown = { confirmar: true, tipoVideo: "institucional" }) => POST(corpo(body), ctx(id))
const previa = (id: string) => GET(new NextRequest("http://localhost/api/jobs/x/transferir"), ctx(id))
const como = (usuario: string) => { estado.sessao = { user: { id: usuario, organizacaoId: org, tipo: "admin" } } }
const job = (extra: Record<string, unknown> = {}) => db.demanda.create({ data: {
  organizacaoId: org, codigo: `${p}-${randomUUID().slice(0, 6)}`, titulo: "Card errado", descricao: "Teste", cidade: "Teste",
  departamento: "eventos", tipoVideo: "cobertura_evento", area: "audiovisual", solicitanteId: admin,
  statusInterno: "planejamento", statusVisivel: "producao", ...extra,
} })
const ator = { organizacaoId: org, usuarioId: admin }

beforeAll(async () => {
  await db.organizacao.create({ data: { id: org, nome: org, slug: org } })
  for (const [id, papel] of [[admin, "admin"], [gestor, "gestor"], [lider, "operacao"]] as const) {
    await db.usuario.create({ data: { id, nome: id, tipo: "admin", senhaHash: "sem-login" } })
    await db.usuarioOrganizacao.create({ data: { usuarioId: id, organizacaoId: org, papel, areas: [], liderAudiovisual: id === lider } })
  }
  await db.videomaker.create({ data: { id: vm, nome: "Profissional sintético", redesSociais: [], areasAtuacao: [], habilidades: [], equipamentos: [] } })
  await db.videomakerOrganizacao.create({ data: { videomakerId: vm, organizacaoId: org, valorDiaria: 500 } })
  await db.videomaker.create({ data: { id: vmVop, nome: "Videomaker do VOP", tipoContrato: "interno", redesSociais: [], areasAtuacao: [], habilidades: [], equipamentos: [] } })
  await db.videomakerOrganizacao.create({ data: { videomakerId: vmVop, organizacaoId: org, tipoContrato: "externo", valorDiaria: 500 } })
  await db.videomaker.create({ data: { id: vmInterno, nome: "Videomaker da casa", tipoContrato: "interno", redesSociais: [], areasAtuacao: [], habilidades: [], equipamentos: [] } })
  await db.videomakerOrganizacao.create({ data: { videomakerId: vmInterno, organizacaoId: org, tipoContrato: "interno", valorDiaria: 500 } })
  await db.editor.create({ data: { id: editor, nome: "Editor sintético", especialidade: [], habilidades: [], redesSociais: [], areasAtuacao: [], equipamentos: [] } })
})
beforeEach(async () => {
  como(admin)
  await db.custoVideomaker.deleteMany({ where: { organizacaoId: org } })
  await db.demanda.deleteMany({ where: { organizacaoId: org } })
  await db.eventoAuditoria.deleteMany({ where: { organizacaoId: org } })
})
afterAll(async () => {
  await db.custoVideomaker.deleteMany({ where: { organizacaoId: org } })
  await db.organizacao.delete({ where: { id: org } })
  await db.videomaker.deleteMany({ where: { id: { in: [vm, vmVop, vmInterno] } } })
  await db.editor.deleteMany({ where: { id: editor } })
  await db.usuario.deleteMany({ where: { id: { in: [admin, gestor, lider] } } })
  await Promise.all([db.$disconnect(), prismaAuth.$disconnect()])
})

describe("conversão", () => {
  it("tira as duas marcas, volta à triagem, cancela convite pendente e registra histórico e auditoria", async () => {
    const d = await job({ statusInterno: "videomaker_notificado" })
    const convite = await db.$transaction((tx) => emitirConvite(tx, ator, d.id, vm))
    await db.eventoAuditoria.deleteMany({ where: { organizacaoId: org } })

    const prev = await (await previa(d.id)).json()
    expect(prev).toMatchObject({ jaEstava: false, impedimentos: [], convitesPendentes: 1, statusDestino: "aguardando_triagem" })

    const r = await transferir(d.id)
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ fluxo: "demanda", jaEstava: false, convitesCancelados: 1 })

    expect(await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({
      departamento: "audiovisual", tipoVideo: "institucional", statusInterno: "aguardando_triagem", statusVisivel: "entrada",
      // O registro é o mesmo: nada de cópia.
      codigo: d.codigo, titulo: d.titulo,
    })
    expect((await db.conviteVideomaker.findUniqueOrThrow({ where: { id: convite.id } })).status).toBe("substituido")

    const hist = await db.historicoStatus.findMany({ where: { demandaId: d.id } })
    expect(hist).toHaveLength(1)
    expect(hist[0]).toMatchObject({ statusAnterior: "videomaker_notificado", statusNovo: "aguardando_triagem", usuarioId: admin })
    expect(hist[0].observacao).toContain("antes: eventos / cobertura_evento")
    expect(hist[0].observacao).toContain("1 convite(s) cancelado(s)")

    const aud = await db.eventoAuditoria.findMany({ where: { organizacaoId: org, acao: "demanda.transferir" } })
    expect(aud).toHaveLength(1)
    expect(aud[0]).toMatchObject({ recurso: "demanda", recursoId: d.id, atorId: admin, resultado: "sucesso" })

    // Duas abas, clique duplo: o segundo não grava nada.
    const de_novo = await transferir(d.id)
    expect(await de_novo.json()).toMatchObject({ jaEstava: true })
    expect(await db.historicoStatus.count({ where: { demandaId: d.id } })).toBe(1)
    expect(await db.eventoAuditoria.count({ where: { organizacaoId: org, acao: "demanda.transferir" } })).toBe(1)
  })

  it("urgente vai para urgência aprovada; quem ainda espera aprovação continua esperando", async () => {
    const urgente = await job({ statusInterno: "planejamento", prioridade: "urgente" })
    expect((await transferir(urgente.id)).status).toBe(200)
    expect(await db.demanda.findUniqueOrThrow({ where: { id: urgente.id } })).toMatchObject({ statusInterno: "urgencia_aprovada", statusVisivel: "producao" })

    const pendente = await job({ statusInterno: "aguardando_aprovacao_interna", statusVisivel: "entrada" })
    expect((await transferir(pendente.id)).status).toBe(200)
    expect(await db.demanda.findUniqueOrThrow({ where: { id: pendente.id } })).toMatchObject({ statusInterno: "aguardando_aprovacao_interna", departamento: "audiovisual" })
    // A etapa não mudou: a linha do histórico é edição de campo, não transição.
    expect((await db.historicoStatus.findFirstOrThrow({ where: { demandaId: pendente.id } })).statusNovo).toBe(EVENTO_EDICAO)
  })

  it("caixa de Aprovações: converter em Demanda pela rota antiga, com confirmação, mantém o portão", async () => {
    const d = await job({ statusInterno: "aguardando_aprovacao_interna", statusVisivel: "entrada" })
    const conv = (body: unknown) => CONVERTER(
      new NextRequest("http://localhost/api/jobs/x/converter", { method: "POST", body: JSON.stringify(body) }), ctx(d.id))
    // Sem `confirmar` a rota recusa — o que a tela de Aprovações mandava antes.
    expect((await conv({ para: "demanda" })).status).toBe(400)
    const r = await conv({ para: "demanda", confirmar: true })
    expect(r.status).toBe(200)
    expect(await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({
      departamento: "audiovisual", tipoVideo: "outro", statusInterno: "aguardando_aprovacao_interna", statusVisivel: "entrada",
    })
  })

  it("exige confirmação explícita", async () => {
    const d = await job()
    const r = await transferir(d.id, { tipoVideo: "outro" })
    expect(r.status).toBe(400)
    expect((await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).departamento).toBe("eventos")
  })

  it("aprovado como Job por engano: volta como foi pedido, com o departamento e o tipo de antes", async () => {
    const d = await job({ departamento: "growth", tipoVideo: "reels", statusInterno: "aguardando_aprovacao_interna", statusVisivel: "entrada" })
    // O que o "Aprovar como Job" da tela de Aprovações faz antes de aprovar.
    const conv = await CONVERTER(
      new NextRequest("http://localhost/api/jobs/x/converter", { method: "POST", body: JSON.stringify({ para: "job" }) }), ctx(d.id))
    expect(conv.status).toBe(200)
    await db.demanda.update({ where: { id: d.id }, data: { statusInterno: "aguardando_triagem", statusVisivel: "entrada" } })

    expect(await (await previa(d.id)).json()).toMatchObject({ origem: { departamento: "growth", tipoVideo: "reels" } })
    expect((await transferir(d.id, { confirmar: true, tipoVideo: "reels" })).status).toBe(200)
    expect(await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({ departamento: "growth", tipoVideo: "reels" })
    const ultima = await db.historicoStatus.findFirstOrThrow({ where: { demandaId: d.id }, orderBy: { createdAt: "desc" } })
    expect(ultima.observacao).toContain("voltou como foi pedido (growth / reels)")
  })

  it("Job que nasceu Job não tem origem: vai para o audiovisual neutro", async () => {
    const d = await job()
    expect((await (await previa(d.id)).json()).origem).toBeNull()
  })
})

describe("o caso VOP-26-0098: card com videomaker externo vai e volta", () => {
  it("sai de Gravações Externas de verdade, sem cópia, com histórico nos dois sentidos", async () => {
    // Exatamente como em produção: reels do audiovisual, captação agendada,
    // videomaker com vínculo externo e editor escalados.
    const d = await job({
      departamento: "audiovisual", tipoVideo: "reels", classificacao: "b2b",
      statusInterno: "captacao_agendada", statusVisivel: "producao", videomakerId: vmVop, editorId: editor,
    })
    expect(await quadro(d.id)).toBe("jobs")

    // A prévia não diz mais "já estava": avisa quem sai, sem bloquear.
    const prev = await (await previa(d.id)).json()
    expect(prev).toMatchObject({ jaEstava: false, impedimentos: [], videomakerQueSai: "Videomaker do VOP", statusDestino: "aguardando_triagem", trocaTipo: false })

    // O botão da ficha passa pela rota antiga de conversão, com confirmação.
    const ida = await converter(d.id, { para: "demanda", confirmar: true, tipoVideo: "outro" })
    expect(ida.status).toBe(200)
    expect(await ida.json()).toMatchObject({ fluxo: "demanda", jaEstava: false, videomakerRemovido: "Videomaker do VOP" })
    expect(await quadro(d.id)).toBe("demandas")
    expect(await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({
      id: d.id, codigo: d.codigo, departamento: "audiovisual", tipoVideo: "reels",
      videomakerId: null, editorId: editor, statusInterno: "aguardando_triagem", statusVisivel: "entrada",
    })
    expect(await db.demanda.count({ where: { codigo: d.codigo } })).toBe(1)

    // E volta: "Converter em gravação externa".
    const volta = await converter(d.id, { para: "job" })
    expect(volta.status).toBe(200)
    expect(await volta.json()).toMatchObject({ fluxo: "job", jaEstava: false })
    expect(await quadro(d.id)).toBe("jobs")
    expect(await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({
      id: d.id, departamento: "eventos", tipoVideo: "cobertura_evento", editorId: editor, statusInterno: "aguardando_triagem",
    })

    // Converter de novo não faz nada: "já está" agora é a verdade do quadro.
    expect(await (await converter(d.id, { para: "job" })).json()).toMatchObject({ jaEstava: true })

    // E de novo para Demandas: volta como foi pedido (audiovisual / reels).
    expect((await converter(d.id, { para: "demanda", confirmar: true })).status).toBe(200)
    expect(await quadro(d.id)).toBe("demandas")
    expect(await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({ departamento: "audiovisual", tipoVideo: "reels" })

    const hist = await db.historicoStatus.findMany({ where: { demandaId: d.id }, orderBy: { createdAt: "asc" } })
    expect(hist.map((h) => h.observacao?.split(" — ")[0])).toEqual([
      "Transferido de Gravações Externas para Demandas (audiovisual)",
      "Convertido em Job",
      "Transferido de Gravações Externas para Demandas (audiovisual)",
    ])
    expect(hist[0]).toMatchObject({ statusAnterior: "captacao_agendada", statusNovo: "aguardando_triagem", usuarioId: admin })
    expect(hist[0].observacao).toContain("Videomaker do VOP saiu do card")
    expect(hist[2].observacao).toContain("voltou como foi pedido (audiovisual / reels)")
    expect(await db.eventoAuditoria.count({ where: { organizacaoId: org, acao: "demanda.transferir", recursoId: d.id } })).toBe(2)
  })

  it("convite aceito não prende mais o card: o videomaker sai e o convite deixa de valer", async () => {
    const d = await job({ statusInterno: "videomaker_notificado" })
    const c = await db.$transaction((tx) => emitirConvite(tx, ator, d.id, vm))
    await db.$transaction((tx) => responderConvite(tx, { organizacaoId: org, token: c.token, acao: "aceitar", origem: "automacao", videomakerId: vm }))
    expect((await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).videomakerId).toBe(vm)

    const prev = await (await previa(d.id)).json()
    expect(prev).toMatchObject({ jaEstava: false, impedimentos: [], convitesAceitos: 1, trocaTipo: true })

    const r = await transferir(d.id)
    expect(r.status).toBe(200)
    expect(await quadro(d.id)).toBe("demandas")
    expect(await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({
      departamento: "audiovisual", tipoVideo: "institucional", videomakerId: null, statusInterno: "aguardando_triagem",
    })
    expect((await db.conviteVideomaker.findUniqueOrThrow({ where: { id: c.id } })).status).toBe("substituido")
  })

  it("o aviso da gravação ainda na fila para quem sai do card é cancelado; o dos outros fica", async () => {
    const tel = "5511987650000", outro = "5511912340000"
    await db.videomaker.update({ where: { id: vm }, data: { telefone: tel } })
    try {
      const d = await job({ statusInterno: "videomaker_aceitou", videomakerId: vm })
      const saida = (telefone: string, papel: string) => db.saidaWhatsapp.create({ data: {
        organizacaoId: org, chave: `grav:${d.id}:confirmada:2026-12-03:${papel}:${hashTelefone(telefone).slice(0, 12)}`,
        origem: "manual", referencia: d.id, destinatarioTipo: "teste", destinatarioId: papel, telefoneHash: hashTelefone(telefone),
        expiraEm: new Date(Date.now() + 86400_000), conteudoExpiraEm: new Date(Date.now() + 86400_000),
      } })
      const doVideomaker = await saida(tel, "videomaker"), daOperacao = await saida(outro, "operacao")

      expect((await transferir(d.id)).status).toBe(200)
      expect(await quadro(d.id)).toBe("demandas")
      expect(await db.saidaWhatsapp.findUniqueOrThrow({ where: { id: doVideomaker.id } })).toMatchObject({ estado: "cancelado", motivo: "convite_substituido" })
      expect((await db.saidaWhatsapp.findUniqueOrThrow({ where: { id: daOperacao.id } })).estado).toBe("aguardando")
    } finally {
      await db.saidaWhatsapp.deleteMany({ where: { organizacaoId: org } })
      await db.videomaker.update({ where: { id: vm }, data: { telefone: null } })
    }
  })

  it("Demanda com videomaker interno: converter em gravação externa recusa, explica e não grava", async () => {
    const d = await job({ departamento: "audiovisual", tipoVideo: "reels", videomakerId: vmInterno })
    expect(await quadro(d.id)).toBe("demandas")
    const r = await converter(d.id, { para: "job" })
    expect(r.status).toBe(409)
    expect((await r.json()).error).toContain("videomaker interno")
    expect(await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({ departamento: "audiovisual", tipoVideo: "reels", videomakerId: vmInterno })
    expect(await db.historicoStatus.count({ where: { demandaId: d.id } })).toBe(0)
  })

  it("Growth não vira gravação externa", async () => {
    const d = await job({ area: "design", departamento: "growth", tipoVideo: "reels" })
    expect((await converter(d.id, { para: "job" })).status).toBe(400)
  })
})

describe("bloqueio", () => {
  it("depois da captação, a transferência é recusada e nada é gravado", async () => {
    const d = await job({ departamento: "audiovisual", tipoVideo: "reels", videomakerId: vmVop, statusInterno: "captacao_realizada" })
    const r = await transferir(d.id)
    expect(r.status).toBe(409)
    expect((await r.json()).impedimentos).toEqual([expect.objectContaining({ codigo: "etapa_avancada" })])
    expect(await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({ videomakerId: vmVop, statusInterno: "captacao_realizada" })
    expect(await quadro(d.id)).toBe("jobs")
    expect(await db.historicoStatus.count({ where: { demandaId: d.id } })).toBe(0)
  })

  it("custo lançado impede a transferência", async () => {
    const d = await job()
    await db.custoVideomaker.create({ data: { organizacaoId: org, videomakerId: vm, demandaId: d.id, valor: 300, dataReferencia: new Date() } })
    const r = await transferir(d.id)
    expect(r.status).toBe(409)
    expect((await r.json()).impedimentos).toEqual([expect.objectContaining({ codigo: "custo_lancado" })])
    expect((await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).departamento).toBe("eventos")
  })
})

describe("permissão", () => {
  it("gestor pode", async () => {
    como(gestor)
    const d = await job()
    expect((await transferir(d.id)).status).toBe(200)
    expect((await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).departamento).toBe("audiovisual")
  })

  it("quem só edita demanda (operação, líder do audiovisual) não pode — nem pela rota antiga de conversão", async () => {
    como(lider)
    const d = await job()
    expect((await transferir(d.id)).status).toBe(403)
    expect((await previa(d.id)).status).toBe(403)
    const antiga = await CONVERTER(
      new NextRequest("http://localhost/api/jobs/x/converter", { method: "POST", body: JSON.stringify({ para: "demanda", confirmar: true }) }),
      ctx(d.id)
    )
    expect(antiga.status).toBe(403)
    expect(await db.demanda.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({ departamento: "eventos", statusInterno: "planejamento" })
    expect(await db.historicoStatus.count({ where: { demandaId: d.id } })).toBe(0)
  })

  it("card de outra empresa responde 404", async () => {
    const outra = `${p}-outra`
    await db.organizacao.create({ data: { id: outra, nome: outra, slug: outra } })
    try {
      const d = await db.demanda.create({ data: {
        organizacaoId: outra, codigo: `${p}-x`, titulo: "Alheio", descricao: "Teste", cidade: "Teste",
        departamento: "eventos", tipoVideo: "cobertura_evento", solicitanteId: admin, statusInterno: "planejamento",
      } })
      expect((await transferir(d.id)).status).toBe(404)
    } finally {
      await db.organizacao.delete({ where: { id: outra } })
    }
  })
})
