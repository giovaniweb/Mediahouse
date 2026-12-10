import { describe, expect, it } from "vitest"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { ArquivosDaGravacao } from "@/components/jobs/ArquivosDaGravacao"
import type { GravacaoDoPasso } from "@/components/jobs/PassoDaGravacao"
import { OBSERVACAO_DO_FINAL_DIRETO } from "@/lib/etapas-da-gravacao"

// A ficha da gravação (10/12/2026): o vídeo final direto e os vários arquivos.
const nada = async () => {}
const job = (j: Partial<GravacaoDoPasso>): GravacaoDoPasso => ({
  id: "dem-1", statusInterno: "captacao_realizada", videomakerId: "vm-1", videomaker: { nome: "Gabriel Landin" },
  edicaoPor: "equipe", dataCaptacao: "2026-11-27T10:00:00.000Z", ...j,
} as GravacaoDoPasso)
const arquivos = (j: GravacaoDoPasso, podeEditar = true) => renderToStaticMarkup(createElement(ArquivosDaGravacao, {
  job: j, podeEditar, onSalvar: nada, onAvancar: nada, onAtualizar: nada, onEnviarArquivo: async () => "",
  onRegistrarVideo: nada, onRemoverVideo: nada,
}))

describe("o vídeo final direto na ficha", () => {
  it("gravou e falta o material: a gestão vê \"Enviar o vídeo final direto\"", () => {
    expect(arquivos(job({}))).toContain("Enviar o vídeo final direto, sem os brutos")
  })
  it("quem não edita não vê; com os brutos no card, também não", () => {
    expect(arquivos(job({}), false)).not.toContain("final direto")
    expect(arquivos(job({ linkBrutos: "https://drive.google.com/drive/folders/b" }))).not.toContain("final direto")
  })
  it("a edição é do videomaker: o campo do vídeo pronto já aberto traz o aviso de pular os brutos", () => {
    const html = arquivos(job({ edicaoPor: "videomaker" }))
    expect(html).toContain("Estou enviando os arquivos finais, sem os brutos.")
  })
  it("depois: os brutos aparecem como pulados", () => {
    const html = arquivos(job({ statusInterno: "aprovado", linkFinal: "https://drive.google.com/file/d/x/view",
      historicos: [{ statusNovo: "aprovado", createdAt: "2026-12-10T12:00:00.000Z", observacao: OBSERVACAO_DO_FINAL_DIRETO }] }))
    expect(html).toContain("pulados: o final foi direto")
  })
})

describe("vários arquivos de uma vez", () => {
  it("o seletor aceita vários e o colar pede um link por linha", () => {
    const html = arquivos(job({}))
    expect(html).toContain("um por linha")
    // A aba padrão dos brutos é o link; o vídeo pronto abre na de arquivo.
    const pronto = arquivos(job({ edicaoPor: "videomaker" }))
    expect(pronto).toMatch(/<input[^>]*type="file"[^>]*multiple=""/)
    expect(pronto).toContain("pode ser mais de um")
  })
  it("dois brutos: uma linha por arquivo, cada um com abrir e tirar", () => {
    const html = arquivos(job({ statusInterno: "brutos_enviados", linkBrutos: "https://drive.google.com/drive/folders/b", arquivos: [
      { id: "1", tipoArquivo: "bruto", url: "/api/midia/org/o/videos/dem-1/a.mp4", nomeArquivo: "cam A.mp4" },
      { id: "2", tipoArquivo: "bruto", url: "https://drive.google.com/drive/folders/b", nomeArquivo: "Pasta" },
    ] }))
    expect(html).toContain("2 arquivos")
    expect(html).toContain('aria-label="Abrir cam A.mp4"')
    expect(html).toContain('aria-label="Baixar cam A.mp4"')
    expect(html.match(/>Tirar</g)).toHaveLength(2)
  })
})
