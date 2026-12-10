import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import { NextRequest } from "next/server"

// Giovani, 10/12/2026: "às vezes eu não quero colocar o bruto, eu quero colocar
// direto o arquivo final" e "selecionar mais de um arquivo de uma vez". Rotas
// reais e banco real: o vídeo final entra sem brutos e a gravação vai do
// agendado para Para enviar ao cliente, com o histórico dizendo que os brutos
// foram pulados; e vários brutos e vários vídeos entram no mesmo card, cada um
// um registro. Só a sessão, o Storage e o segundo plano são simulados.
const { estado, tarefas } = vi.hoisted(() => ({
  estado: { sessao: null as null | { user: { id: string; organizacaoId: string; tipo: string; papel: string; name: string } } },
  tarefas: [] as { rotulo: string; tarefa: () => Promise<unknown> }[],
}))
vi.mock("@/lib/auth", () => ({ auth: async () => estado.sessao }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock("@/lib/notificar", () => ({ emSegundoPlano: (tarefa: () => Promise<unknown>, rotulo: string) => { tarefas.push({ rotulo, tarefa }) } }))
vi.mock("@/lib/midia-limite", () => ({ conferirUpload: async () => null, recusarUploads: async () => null }))
vi.mock("@/lib/transcode", () => ({ precisaTranscodeConferindo: async () => false, enqueueTranscode: async () => false }))

import { prismaBase as db } from "@/lib/prisma"
import { prismaAuth } from "@/lib/prisma-auth"
import { PRESETS } from "@/lib/permissoes"
import { PATCH as registrarArquivo } from "@/app/api/demandas/[id]/upload-video/route"
import { PATCH as mover } from "@/app/api/demandas/[id]/status/route"
import { MARCA_DO_FINAL_DIRETO, STATUS_DO_FINAL_DIRETO, brutosPulados, statusAoGravarMaterial } from "@/lib/etapas-da-gravacao"

const p = `final-direto-${randomUUID().slice(0, 8)}`, org = `${p}-org`
const admin = `${p}-admin`, vm = `${p}-vm`, vmLogin = `${p}-vm-login`

function como(id: string, papel: string) {
  estado.sessao = { user: { id, organizacaoId: org, tipo: papel, papel, name: id } }
}
const params = (id: string) => ({ params: Promise.resolve({ id }) })
const subido = (id: string, nome: string) => `/api/midia/org/${org}/videos/${id}/${nome}`

/** Gravada, esperando o material: o card do print (VOP-26-0007). */
async function agendada(edicaoPor: "equipe" | "videomaker" | null = "equipe") {
  const id = `${p}-${randomUUID().slice(0, 6)}`
  await db.demanda.create({ data: {
    id, organizacaoId: org, codigo: id, titulo: "Cobertura de evento", descricao: "Evento.",
    area: "audiovisual", departamento: "eventos", tipoVideo: "cobertura_evento", tipoGravacao: "evento", cidade: "São Paulo",
    solicitanteId: admin, videomakerId: vm, edicaoPor, statusInterno: "captacao_realizada", statusVisivel: "producao",
    dataCaptacao: new Date("2026-11-27T10:00:00.000Z"),
  } })
  return id
}

const registrar = (id: string, corpo: object) => registrarArquivo(
  new NextRequest(`http://localhost/api/demandas/${id}/upload-video`, { method: "PATCH", body: JSON.stringify(corpo) }), params(id))
const moverPara = (id: string, corpo: object) => mover(
  new NextRequest(`http://localhost/api/demandas/${id}/status`, { method: "PATCH", body: JSON.stringify({ origem: "manual", ...corpo }) }), params(id))
async function rodarSegundoPlano() {
  for (const t of tarefas.splice(0)) await t.tarefa()
}

beforeAll(async () => {
  vi.stubEnv("NEXTAUTH_SECRET", "segredo-so-do-teste")
  vi.stubEnv("NEXTAUTH_URL", "https://nuflow.test/")
  await db.organizacao.create({ data: { id: org, nome: p, slug: p } })
  await db.usuario.create({ data: { id: admin, nome: "Giovani", email: `${admin}@exemplo.test`, tipo: "admin", senhaHash: "sem-login" } })
  await db.usuarioOrganizacao.create({ data: { usuarioId: admin, organizacaoId: org, areas: ["audiovisual"], papel: "admin" } })
  await db.usuario.create({ data: { id: vmLogin, nome: "Gabriel", email: `${vmLogin}@exemplo.test`, tipo: "videomaker", senhaHash: "sem-login" } })
  await db.videomaker.create({ data: { id: vm, nome: "Gabriel Landin", usuarioId: vmLogin } })
  await db.usuarioOrganizacao.create({ data: { usuarioId: vmLogin, organizacaoId: org, areas: ["audiovisual"], papel: "videomaker" } })
  await db.permissaoUsuario.create({ data: { usuarioId: vmLogin, organizacaoId: org, ...PRESETS.videomaker } })
  await db.videomakerOrganizacao.create({ data: { organizacaoId: org, videomakerId: vm, tipoContrato: "externo" } })
})

beforeEach(() => { tarefas.length = 0; estado.sessao = null })

afterAll(async () => {
  const ids = (await db.demanda.findMany({ where: { organizacaoId: org }, select: { id: true } })).map((d) => d.id)
  await db.saidaWhatsapp.deleteMany({ where: { organizacaoId: org } })
  await db.jobAutomacao.deleteMany({ where: { organizacaoId: org } })
  await db.agenteExecucao.deleteMany({ where: { organizacaoId: org } })
  await db.notaFiscalUpload.deleteMany({ where: { demandaId: { in: ids } } })
  await db.custoVideomaker.deleteMany({ where: { organizacaoId: org } })
  await db.arquivo.deleteMany({ where: { demandaId: { in: ids } } })
  await db.historicoStatus.deleteMany({ where: { demandaId: { in: ids } } })
  await db.alertaIA.deleteMany({ where: { organizacaoId: org } })
  await db.demanda.deleteMany({ where: { organizacaoId: org } })
  await db.videomakerOrganizacao.deleteMany({ where: { organizacaoId: org } })
  await db.videomaker.deleteMany({ where: { id: vm } })
  await db.permissaoUsuario.deleteMany({ where: { organizacaoId: org } })
  await db.usuarioOrganizacao.deleteMany({ where: { organizacaoId: org } })
  await db.organizacao.delete({ where: { id: org } })
  await db.usuario.deleteMany({ where: { id: { in: [admin, vmLogin] } } })
  vi.unstubAllEnvs()
  await Promise.all([db.$disconnect(), prismaAuth.$disconnect()])
})

describe("vídeo final direto, sem os brutos", () => {
  it("dois vídeos subidos e a gravação vai do agendado para Para enviar ao cliente, com os brutos pulados no histórico", async () => {
    const id = await agendada()
    como(admin, "admin")
    for (const nome of ["parte-1.mp4", "parte-2.mp4"]) {
      expect((await registrar(id, { url: subido(id, nome), tipo: "final", nomeArquivo: nome })).status).toBe(200)
    }
    // Sem a marca, o vídeo sozinho não anda a gravação de edição nossa.
    const antes = await db.demanda.findUniqueOrThrow({ where: { id } })
    expect(antes.statusInterno).toBe("captacao_realizada")
    expect(statusAoGravarMaterial(antes, {})).toBeNull()

    const res = await moverPara(id, { statusInterno: STATUS_DO_FINAL_DIRETO, finalDireto: true })
    expect(res.status).toBe(200)
    const d = await db.demanda.findUniqueOrThrow({ where: { id }, include: { historicos: true, arquivos: true } })
    expect(d.statusInterno).toBe("aprovado")
    expect(d.linkBrutos).toBeNull()
    expect(d.linkFinal).toBe(subido(id, "parte-2.mp4"))
    expect(d.arquivos.filter((a) => a.tipoArquivo === "final").map((a) => a.nomeArquivo).sort()).toEqual(["parte-1.mp4", "parte-2.mp4"])
    const h = d.historicos.find((x) => x.statusNovo === "aprovado")!
    expect(h.statusAnterior).toBe("captacao_realizada")
    expect(h.usuarioId).toBe(admin)
    expect(h.observacao?.startsWith(MARCA_DO_FINAL_DIRETO)).toBe(true)
    expect(brutosPulados(d)).toBe(true)

    // O material chegou: a nota do videomaker externo é pedida, como sempre.
    // E nenhum aviso de "brutos chegaram" (o do editor) sai.
    expect(tarefas.map((t) => t.rotulo)).toContain("nf-upload-brutos")
    expect(tarefas.map((t) => t.rotulo)).toContain("aviso-gravacao")
    await rodarSegundoPlano()
    expect(await db.notaFiscalUpload.count({ where: { demandaId: id, videomakerId: vm } })).toBe(1)
  })

  it("o link colado vale como vídeo final direto também", async () => {
    const id = await agendada(null)
    como(admin, "admin")
    expect((await registrar(id, { url: "https://drive.google.com/file/d/abc/view", tipo: "final", nomeArquivo: "Vídeo no Drive" })).status).toBe(200)
    expect((await moverPara(id, { statusInterno: "aprovado", finalDireto: true })).status).toBe(200)
    expect((await db.demanda.findUniqueOrThrow({ where: { id } })).statusInterno).toBe("aprovado")
  })

  it("sem o vídeo final, recusa e nada muda", async () => {
    const id = await agendada()
    como(admin, "admin")
    const res = await moverPara(id, { statusInterno: "aprovado", finalDireto: true })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/vídeo final/)
    const d = await db.demanda.findUniqueOrThrow({ where: { id }, include: { historicos: true } })
    expect(d.statusInterno).toBe("captacao_realizada")
    expect(d.historicos).toHaveLength(0)
  })

  it("com os brutos no card, recusa: o fluxo normal segue igual", async () => {
    const id = await agendada()
    como(admin, "admin")
    await registrar(id, { url: subido(id, "bruto.mp4"), tipo: "brutos", nomeArquivo: "bruto.mp4" })
    await registrar(id, { url: subido(id, "final.mp4"), tipo: "final", nomeArquivo: "final.mp4" })
    expect((await moverPara(id, { statusInterno: "aprovado", finalDireto: true })).status).toBe(400)
    // O caminho de sempre: brutos chegaram, vai para a edição.
    expect((await moverPara(id, { statusInterno: "brutos_enviados" })).status).toBe(200)
    const d = await db.demanda.findUniqueOrThrow({ where: { id }, include: { historicos: true } })
    expect(d.statusInterno).toBe("brutos_enviados")
    expect(d.historicos.some((h) => h.observacao?.startsWith(MARCA_DO_FINAL_DIRETO))).toBe(false)
  })

  it("o videomaker não pula os brutos pelo card (a permissão não abriu)", async () => {
    const id = await agendada()
    como(admin, "admin")
    await registrar(id, { url: subido(id, "final.mp4"), tipo: "final", nomeArquivo: "final.mp4" })
    como(vmLogin, "videomaker")
    const res = await moverPara(id, { statusInterno: "aprovado", finalDireto: true })
    expect(res.status).toBe(403)
    expect((await db.demanda.findUniqueOrThrow({ where: { id } })).statusInterno).toBe("captacao_realizada")
  })
})

describe("vários arquivos de uma vez", () => {
  it("três brutos (dois subidos e um link) ficam todos no card, e o material completo anda a gravação", async () => {
    const id = await agendada()
    como(admin, "admin")
    const urls = [subido(id, "cam-a.mp4"), subido(id, "cam-b.mp4"), "https://drive.google.com/drive/folders/xyz"]
    for (const [i, url] of urls.entries()) {
      const res = await registrar(id, { url, tipo: "brutos", nomeArquivo: `bruto ${i + 1}` })
      expect(res.status).toBe(200)
    }
    const d = await db.demanda.findUniqueOrThrow({ where: { id }, include: { arquivos: true } })
    expect(d.arquivos.filter((a) => a.tipoArquivo === "bruto")).toHaveLength(3)
    expect(d.linkBrutos).toBe(urls[2])
    // A tela anda a gravação uma vez, no fim, com o último que entrou.
    const status = statusAoGravarMaterial(d, { linkBrutos: urls[2] })
    expect(status).toBe("brutos_enviados")
    expect((await moverPara(id, { statusInterno: status })).status).toBe(200)
    expect((await db.demanda.findUniqueOrThrow({ where: { id } })).statusInterno).toBe("brutos_enviados")

    // Tirar um bruto: o link do card passa ao que ficou por último.
    const ultimo = d.arquivos.find((a) => a.url === urls[2])!
    expect((await registrar(id, { url: null, tipo: "brutos", arquivoId: ultimo.id })).status).toBe(200)
    expect((await db.demanda.findUniqueOrThrow({ where: { id } })).linkBrutos).toBe(urls[1])
  })

  it("o mesmo arquivo registrado duas vezes entra uma", async () => {
    const id = await agendada()
    como(admin, "admin")
    await registrar(id, { url: subido(id, "x.mp4"), tipo: "brutos", nomeArquivo: "x.mp4" })
    await registrar(id, { url: subido(id, "x.mp4"), tipo: "brutos", nomeArquivo: "x.mp4" })
    expect(await db.arquivo.count({ where: { demandaId: id, tipoArquivo: "bruto" } })).toBe(1)
  })
})
