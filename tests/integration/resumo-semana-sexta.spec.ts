import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from "vitest"
import { randomUUID } from "node:crypto"
import { NextRequest } from "next/server"
const { estado } = vi.hoisted(() => ({ estado: { sessao: null as null | { user: { id: string; organizacaoId: string; tipo: string } } } }))
vi.mock("@/lib/auth", () => ({ auth: async () => estado.sessao }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))
// O desenho (next/og) tem teste próprio em tests/unit/resumo-semana-imagem.spec.ts;
// aqui o fetch é falso e o next/og depende dele para carregar o WASM.
const { desenhar } = vi.hoisted(() => ({ desenhar: vi.fn(async (f: { area: string; semana: { de: string }; entregues: { total: number } }) => ({ base64: "iVBORw0KGgo=", mimetype: "image/png" as const, nomeArquivo: `resumo-${f.area}.png` })) }))
vi.mock("@/lib/resumo-semana-imagem", () => ({
  imagemDoResumo: desenhar,
  pngDoResumo: async () => Buffer.from("iVBORw0KGgo=", "base64"),
  nomeDoArquivo: (f: { area: string; semana: { de: string } }) => `resumo-${f.area}-${f.semana.de}.png`,
}))
import { prismaBase as db } from "@/lib/prisma"
import { prismaAuth } from "@/lib/prisma-auth"
import { encryptSecret } from "@/lib/secret-crypto"
import { processarSaidas } from "@/lib/whatsapp-outbox"
import { rodarRelatorioDeSexta } from "@/lib/resumo-semana-envio"
import { GET as listar, PUT as escolher } from "@/app/api/resumo-semana/destinatarios/route"
import { GET as imagem } from "@/app/api/resumo-semana/imagem/route"

// Relatório de sexta: módulo "resumo" desligado por padrão; cada departamento
// vai para quem a gestão escolheu (ou, sem escolha, para os admin e gestores da
// área); a imagem vai pela fila de saída, sem depender das artes ligadas.
const p = `rsx-${randomUUID()}`, a = `${p}-a`, b = `${p}-b`
const giovani = `${p}-giovani`, thalison = `${p}-thalison`, semTel = `${p}-semtel`, vmUser = `${p}-vm`, deFora = `${p}-fora`
const tel = { [giovani]: "5511990001043", [thalison]: "5511990000314", [vmUser]: "5511990007777", [deFora]: "5511990008888" }
const sessao = (id: string, organizacaoId = a) => { estado.sessao = { user: { id, organizacaoId, tipo: "admin" } } }
const put = (body: unknown) => escolher(new NextRequest("http://localhost/api/resumo-semana/destinatarios", { method: "PUT", body: JSON.stringify(body) }))
const reqImagem = (q: string) => new NextRequest(`http://localhost/api/resumo-semana/imagem${q}`)
// Sexta, 18/12/2026, 17h em São Paulo.
const sexta = new Date("2026-12-18T20:00:00Z")
const http = vi.mocked(fetch)

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(sexta)
  vi.stubEnv("EMAIL_ENCRYPTION_KEY", "chave-sintetica-resumo")
  vi.stubEnv("WHATSAPP_EVOLUTION_CONTRATO", "2.3.7")
  vi.stubEnv("WHATSAPP_ARTES", "")
  await db.organizacao.createMany({ data: [a, b].map((id) => ({ id, nome: id, slug: id })) })
  await db.usuario.createMany({ data: [
    { id: giovani, nome: "Giovani Teste", tipo: "admin", senhaHash: "x", telefone: tel[giovani] },
    { id: thalison, nome: "Thalison Teste", tipo: "admin", senhaHash: "x", telefone: tel[thalison] },
    { id: semTel, nome: "Gestor Sem Telefone", tipo: "admin", senhaHash: "x" },
    { id: vmUser, nome: "Videomaker", tipo: "videomaker", senhaHash: "x", telefone: tel[vmUser] },
    { id: deFora, nome: "De Fora", tipo: "admin", senhaHash: "x", telefone: tel[deFora] },
  ] })
  await db.usuarioOrganizacao.createMany({ data: [
    { organizacaoId: a, usuarioId: giovani, papel: "admin", areas: ["audiovisual"] },
    { organizacaoId: a, usuarioId: thalison, papel: "gestor", areas: ["audiovisual", "growth"] },
    { organizacaoId: a, usuarioId: semTel, papel: "gestor", areas: [] },
    { organizacaoId: a, usuarioId: vmUser, papel: "videomaker", areas: [] },
    { organizacaoId: b, usuarioId: deFora, papel: "admin", areas: [] },
  ] })
  await db.moduloOrganizacao.createMany({ data: [
    { organizacaoId: a, modulo: "resumo", ativo: true }, { organizacaoId: a, modulo: "growth", ativo: true },
  ] })
  await db.configWhatsapp.create({ data: { organizacaoId: a, instanceId: `${p}-inst`, instanceUrl: "https://example.invalid", apiKey: "api-nao-expor", ativo: true, webhookSecret: encryptSecret("segredo") } })
  const base = { descricao: "Fixture", departamento: "teste", tipoVideo: "reels", cidade: "Teste", solicitanteId: giovani, organizacaoId: a }
  await db.demanda.createMany({ data: [
    { ...base, id: `${p}-av`, codigo: `${p}-av`, titulo: "Vídeo", area: "audiovisual", statusVisivel: "para_postar", statusInterno: "aprovado", producaoConcluidaEm: new Date("2026-12-16T15:00:00Z") },
    { ...base, id: `${p}-gr`, codigo: `${p}-gr`, titulo: "Arte", area: "design", statusVisivel: "para_postar", statusInterno: "aprovado", producaoConcluidaEm: new Date("2026-12-17T15:00:00Z") },
  ] as never })
})

beforeEach(async () => {
  http.mockReset(); http.mockResolvedValue(Response.json({ key: { id: randomUUID() } }))
  desenhar.mockClear()
})

afterAll(async () => {
  await db.organizacao.deleteMany({ where: { id: { in: [a, b] } } })
  await db.usuario.deleteMany({ where: { id: { in: [giovani, thalison, semTel, vmUser, deFora] } } })
  await Promise.all([db.$disconnect(), prismaAuth.$disconnect()])
  vi.unstubAllEnvs(); vi.useRealTimers()
})

describe("destinatários do relatório de sexta", () => {
  it("só a gestão vê e escolhe", async () => {
    sessao(vmUser)
    expect((await listar()).status).toBe(403)
    expect((await put({ area: "audiovisual", usuarioIds: [vmUser] })).status).toBe(403)
    estado.sessao = null
    expect((await listar()).status).toBe(401)
  })

  it("sem escolha, cada departamento vai para os admin e gestores que atuam nele", async () => {
    sessao(giovani)
    const r = await (await listar()).json()
    expect(r.ligado).toBe(true)
    const nomes = (area: string) => r.areas.find((x: { area: string }) => x.area === area).pessoas.map((x: { nome: string }) => x.nome)
    expect(nomes("audiovisual")).toEqual(["Gestor Sem Telefone", "Giovani Teste", "Thalison Teste"])
    expect(nomes("growth")).toEqual(["Gestor Sem Telefone", "Thalison Teste"])
    expect(r.areas.every((x: { escolhidos: boolean }) => !x.escolhidos)).toBe(true)
    // Só admin e gestor podem receber; o videomaker e a outra empresa ficam de fora.
    expect(r.candidatos.map((c: { usuarioId: string }) => c.usuarioId).sort()).toEqual([giovani, semTel, thalison].sort())
    expect(r.candidatos.find((c: { usuarioId: string }) => c.usuarioId === semTel).temTelefone).toBe(false)
  })

  it("recusa departamento inválido, videomaker e gente de outra empresa", async () => {
    sessao(giovani)
    expect((await put({ area: "social", usuarioIds: [] })).status).toBe(400)
    expect((await put({ area: "audiovisual", usuarioIds: "x" })).status).toBe(400)
    expect((await put({ area: "audiovisual", usuarioIds: [vmUser] })).status).toBe(400)
    expect((await put({ area: "audiovisual", usuarioIds: [deFora] })).status).toBe(400)
    expect(await db.resumoSemanalDestinatario.count({ where: { organizacaoId: a } })).toBe(0)
  })

  it("Audiovisual para o Giovani e Growth para o Thalison, com auditoria", async () => {
    sessao(giovani)
    const av = await (await put({ area: "audiovisual", usuarioIds: [giovani] })).json()
    expect(av).toMatchObject({ area: "audiovisual", escolhidos: true, pessoas: [{ usuarioId: giovani, temTelefone: true }] })
    await put({ area: "growth", usuarioIds: [thalison, thalison] })
    const linhas = await db.resumoSemanalDestinatario.findMany({ where: { organizacaoId: a }, select: { area: true, usuarioId: true, criadoPorId: true } })
    expect(linhas.sort((x, y) => x.area.localeCompare(y.area))).toEqual([
      { area: "audiovisual", usuarioId: giovani, criadoPorId: giovani },
      { area: "growth", usuarioId: thalison, criadoPorId: giovani },
    ])
    expect(await db.eventoAuditoria.count({ where: { organizacaoId: a, recurso: "resumo_semanal", acao: "configuracao.alterada" } })).toBe(2)
  })
})

describe("envio de sexta às 17h", () => {
  it("fora da sexta não faz nada; empresa sem o módulo, também não", async () => {
    expect(await rodarRelatorioDeSexta(a, new Date("2026-12-17T20:00:00Z"))).toEqual({ ligado: true, foraDoDia: true })
    expect(await rodarRelatorioDeSexta(b, sexta)).toEqual({ ligado: false })
    expect(await db.saidaWhatsapp.count({ where: { organizacaoId: { in: [a, b] } } })).toBe(0)
  })

  it("cada um recebe só a ficha do seu departamento, uma vez por semana", async () => {
    expect(await rodarRelatorioDeSexta(a, sexta)).toMatchObject({ ligado: true, semana: "2026-12-14", enfileirados: 2, semTelefone: 0, recusados: 0 })
    const saidas = await db.saidaWhatsapp.findMany({ where: { organizacaoId: a }, select: { chave: true, destinatarioId: true, estado: true } })
    expect(saidas.map((s) => [s.chave, s.destinatarioId, s.estado]).sort()).toEqual([
      [`resumosemana:v1:audiovisual:2026-12-14:${giovani}`, giovani, "aguardando"],
      [`resumosemana:v1:growth:2026-12-14:${thalison}`, thalison, "aguardando"],
    ])
    // Rodar de novo (cron repetido) não duplica.
    expect(await rodarRelatorioDeSexta(a, sexta)).toMatchObject({ enfileirados: 0, jaEnviados: 2 })
  })

  it("a fila manda a imagem do resumo com a legenda, mesmo com as artes desligadas", async () => {
    // O relógio do teste está na sexta; o do banco, não: a fila agenda pelo de cá.
    await db.saidaWhatsapp.updateMany({ where: { organizacaoId: a }, data: { proximaTentativa: new Date(0) } })
    await db.jobAutomacao.updateMany({ where: { organizacaoId: a }, data: { agendadoPara: new Date(0) } })
    await processarSaidas(a)
    expect(http).toHaveBeenCalledTimes(2)
    const envios = http.mock.calls.map(([url, init]) => ({ url: String(url), corpo: JSON.parse(String((init as RequestInit).body)) }))
    for (const e of envios) {
      expect(e.url).toContain("/message/sendMedia/")
      expect(e.corpo).toMatchObject({ mediatype: "image", mimetype: "image/png" })
    }
    const av = envios.find((e) => e.corpo.number === tel[giovani])!
    expect(av.corpo.caption).toContain("📊 *Resumo da semana — Audiovisual* (14/12 a 20/12)")
    expect(av.corpo.caption).toContain("✅ *1* entregue")
    expect(av.corpo.caption).toContain("/resumo-semana")
    expect(envios.find((e) => e.corpo.number === tel[thalison])!.corpo.caption).toContain("Growth")
    // A imagem é da ficha certa, recalculada na hora de mandar.
    expect(desenhar.mock.calls.map(([f]) => [f.area, f.semana.de, f.entregues.total]).sort()).toEqual([["audiovisual", "2026-12-14", 1], ["growth", "2026-12-14", 1]])
  })

  it("sem escolha e sem telefone: conta e segue", async () => {
    await db.resumoSemanalDestinatario.deleteMany({ where: { organizacaoId: a, area: "growth" } })
    await db.saidaWhatsapp.deleteMany({ where: { organizacaoId: a } })
    expect(await rodarRelatorioDeSexta(a, sexta)).toMatchObject({ enfileirados: 2, semTelefone: 1 })
  })
})

describe("imagem na página", () => {
  it("só a gestão; departamento e semana válidos", async () => {
    sessao(vmUser)
    expect((await imagem(reqImagem("?area=audiovisual"))).status).toBe(403)
    sessao(giovani)
    expect((await imagem(reqImagem("?area=social"))).status).toBe(400)
    expect((await imagem(reqImagem("?area=growth&semana=2027-02-01"))).status).toBe(400)
  })

  it("devolve o PNG, e para baixar com nome de arquivo", async () => {
    sessao(giovani)
    const r = await imagem(reqImagem("?area=audiovisual&semana=2026-12-10"))
    expect(r.status).toBe(200)
    expect(r.headers.get("content-type")).toBe("image/png")
    expect(r.headers.get("content-disposition")).toBeNull()
    const baixar = await imagem(reqImagem("?area=growth&semana=2026-12-10&baixar=1"))
    expect(baixar.headers.get("content-disposition")).toBe('attachment; filename="resumo-growth-2026-12-07.png"')
  })
})
