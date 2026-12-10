import { describe, it, expect } from "vitest"
import { permissaoEfetiva } from "@/lib/permissoes"
import { podeTransicionar, type ActorTransicao, type JobTransicao } from "@/lib/job-transicoes"
import {
  MARCA_DO_FINAL_DIRETO,
  OBSERVACAO_DO_FINAL_DIRETO,
  STATUS_DO_FINAL_DIRETO,
  brutosPulados,
  etapaDaGravacao,
  itensDosArquivos,
  linksColados,
  podeFinalDireto,
  trilhaDoVideo,
} from "@/lib/etapas-da-gravacao"
import { eventoDaMudanca, linksDaEntrega, mensagensDoEvento } from "@/lib/avisos-gravacao-textos"

// O vídeo final direto, sem os brutos (Giovani, 10/12/2026), e os vários
// links colados de uma vez.

const ator = (papel: string, extras: Partial<ActorTransicao> = {}): ActorTransicao => ({
  id: `u-${papel}`, papel, videomakerId: null, origem: "dona",
  permissoes: permissaoEfetiva({ membro: { papel, organizacaoId: "o", statusUsuario: "ativo" }, permissaoExplicita: null, organizacaoId: "o" }),
  ...extras,
})
const SEM_BRUTOS: JobTransicao = { videomakerId: "vm-1", editorId: null, linkBrutos: null, linkFolderBrutos: null, linkFinal: "https://drive.example/final.mp4", motivoImpedimento: null }
const direto = (o: Partial<Parameters<typeof podeTransicionar>[0]> = {}) => podeTransicionar({
  statusAtual: "captacao_realizada", novoStatus: STATUS_DO_FINAL_DIRETO, usuario: ator("admin"), demanda: SEM_BRUTOS,
  entrada: { finalDireto: true }, ...o,
})

describe("a etapa do vídeo final direto", () => {
  it("é Para enviar ao cliente, pulando Em edição", () => {
    expect(STATUS_DO_FINAL_DIRETO).toBe("aprovado")
    expect(etapaDaGravacao({ statusInterno: STATUS_DO_FINAL_DIRETO })).toBe("para_enviar")
  })
  it("o histórico leva a marca de que os brutos foram pulados", () => {
    expect(OBSERVACAO_DO_FINAL_DIRETO.startsWith(MARCA_DO_FINAL_DIRETO)).toBe(true)
  })
})

describe("a guarda do vídeo final direto", () => {
  it("a gestão passa do agendado para Para enviar, sem brutos", () => {
    expect(direto().ok).toBe(true)
    expect(direto({ statusAtual: "videomaker_aceitou" }).ok).toBe(true)
    expect(direto({ statusAtual: "captacao_agendada", usuario: ator("gestor") }).ok).toBe(true)
  })
  it("o link final pode vir no mesmo pedido", () => {
    expect(direto({ demanda: { ...SEM_BRUTOS, linkFinal: null }, entrada: { finalDireto: true, linkFinal: "https://x.example/v" } }).ok).toBe(true)
  })
  it("sem o vídeo final, recusa com precondição", () => {
    const r = direto({ demanda: { ...SEM_BRUTOS, linkFinal: null } })
    expect(r).toMatchObject({ ok: false, codigo: "precondicao" })
  })
  it("com os brutos já no card, recusa: o final segue pela edição", () => {
    expect(direto({ demanda: { ...SEM_BRUTOS, linkBrutos: "https://drive.example/b" } })).toMatchObject({ ok: false, codigo: "precondicao" })
    expect(direto({ demanda: { ...SEM_BRUTOS, linkFolderBrutos: "https://drive.example/p" } })).toMatchObject({ ok: false, codigo: "precondicao" })
  })
  it("fora do agendado, recusa", () => {
    expect(direto({ statusAtual: "editando" })).toMatchObject({ ok: false, codigo: "precondicao" })
    expect(direto({ statusAtual: "planejamento" })).toMatchObject({ ok: false, codigo: "precondicao" })
  })
  it("só leva a Para enviar ao cliente", () => {
    expect(direto({ novoStatus: "edicao_finalizada" })).toMatchObject({ ok: false, codigo: "precondicao" })
  })
  it("não abre a permissão: o videomaker e o espelho continuam de fora", () => {
    expect(direto({ usuario: ator("videomaker", { videomakerId: "vm-1" }) })).toMatchObject({ ok: false, codigo: "fora_do_seu_papel" })
    expect(direto({ usuario: ator("admin", { origem: "espelho" }) })).toMatchObject({ ok: false, codigo: "fora_do_espelho" })
  })
  it("sem a marca, o movimento é o de sempre", () => {
    expect(podeTransicionar({ statusAtual: "captacao_realizada", novoStatus: "aprovado", usuario: ator("admin"), demanda: { ...SEM_BRUTOS, linkFinal: null } }).ok).toBe(true)
  })
})

describe("o vídeo final direto na ficha", () => {
  const hoje = "2026-12-10"
  const agendada = { statusInterno: "captacao_realizada", edicaoPor: "equipe", dataCaptacao: "2026-11-27T10:00:00.000Z" }

  it("é oferecido enquanto a gravação espera o material, sem brutos e com edição", () => {
    expect(podeFinalDireto(agendada)).toBe(true)
    expect(podeFinalDireto({ ...agendada, edicaoPor: null })).toBe(true)
    expect(podeFinalDireto({ ...agendada, edicaoPor: "videomaker" })).toBe(true)
    expect(podeFinalDireto({ ...agendada, edicaoPor: "sem_edicao" })).toBe(false)
    expect(podeFinalDireto({ ...agendada, linkBrutos: "https://d.example/b" })).toBe(false)
    expect(podeFinalDireto({ ...agendada, arquivos: [{ tipoArquivo: "bruto" }] })).toBe(false)
    expect(podeFinalDireto({ ...agendada, statusInterno: "editando" })).toBe(false)
    const video = itensDosArquivos(agendada, hoje).find((i) => i.qual === "video")!
    expect(video).toMatchObject({ finalDireto: true, podeMandar: false, estado: "depois" })
  })

  it("o vídeo já está no card e os brutos não vieram: a linha do vídeo oferece pular os brutos", () => {
    const comVideo = { ...agendada, linkFinal: "https://drive.example/final.mp4" }
    const video = itensDosArquivos(comVideo, hoje).find((i) => i.qual === "video")!
    expect(video).toMatchObject({ estado: "feito", finalDireto: true })
    // Com os brutos no card, não.
    const comBrutos = { ...comVideo, linkBrutos: "https://drive.example/b" }
    expect(itensDosArquivos(comBrutos, hoje).find((i) => i.qual === "video")!.finalDireto).toBe(false)
  })

  it("depois: os brutos aparecem como pulados, e a Edição também", () => {
    const enviada = {
      ...agendada, statusInterno: "aprovado", linkFinal: "https://drive.example/final.mp4",
      historicos: [{ statusNovo: "aprovado", createdAt: "2026-12-10T12:00:00.000Z", observacao: OBSERVACAO_DO_FINAL_DIRETO }],
    }
    expect(brutosPulados(enviada)).toBe(true)
    const brutos = itensDosArquivos(enviada, hoje).find((i) => i.qual === "brutos")!
    expect(brutos).toMatchObject({ estado: "pulado", agora: false, podeMandar: true })
    expect(trilhaDoVideo(enviada, hoje).find((p) => p.id === "edicao")).toMatchObject({ estado: "pulado", detalhe: "final direto" })
    // Os brutos chegaram depois: deixam de estar pulados.
    expect(brutosPulados({ ...enviada, linkBrutos: "https://drive.example/b" })).toBe(false)
  })

  it("o fluxo normal não muda: brutos primeiro, edição nossa", () => {
    const normal = { ...agendada, statusInterno: "editando", linkBrutos: "https://drive.example/b", historicos: [] }
    expect(brutosPulados(normal)).toBe(false)
    expect(trilhaDoVideo(normal, hoje).find((p) => p.id === "edicao")!.estado).toBe("agora")
    expect(itensDosArquivos(normal, hoje).find((i) => i.qual === "video")!.finalDireto).toBe(false)
  })
})

describe("o aviso do vídeo final direto", () => {
  const d = {
    codigo: "VOP-26-0007", titulo: "Cobertura de evento", statusInterno: "aprovado", edicaoPor: "equipe",
    linkBrutos: null, linkFinal: "https://drive.example/final", linkCard: "https://nuflow.test/jobs/x",
    videomaker: { nome: "Gabriel Landin" },
  }
  it("é o de material chegando, e fala do vídeo final, não dos brutos", () => {
    expect(eventoDaMudanca("captacao_realizada", "aprovado")).toBe("material")
    const texto = mensagensDoEvento("material", d as never).operacao!
    expect(texto).toContain("Vídeo final recebido")
    expect(texto).toContain("sem os brutos")
    expect(texto).not.toMatch(/Brutos:/)
    expect(linksDaEntrega(d as never).map((l) => l.rotulo)).toEqual(["Vídeo final", "No NuFlow"])
  })
})

describe("vários links colados, um por linha", () => {
  it("tira linha em branco e repetido, e diz quais não são link", () => {
    expect(linksColados("https://a.example/1\n\n  https://a.example/2 \nhttps://a.example/1?usp=sharing\nnão é link")).toEqual({
      validos: ["https://a.example/1", "https://a.example/2"],
      invalidos: ["não é link"],
    })
  })
})
