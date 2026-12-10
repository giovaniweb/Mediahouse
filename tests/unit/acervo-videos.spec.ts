import { describe, expect, it } from "vitest"
import {
  buscarNoAcervo, contem, radical, lerIndice, linkParaBaixar, linkParaVer, normalizar, partesRealcadas, prepararAcervo,
  termosDaBusca, COLUNAS_DO_INDICE, type IndiceDoAcervo,
} from "@/lib/acervo-busca"
import { papelVeAcervo, MINIATURA_VALIDA } from "@/lib/acervo-videos"
import { PADRAO_MODULOS, moduloDaRota } from "@/lib/modulos"

const indice: IndiceDoAcervo = {
  versao: 1,
  geradoEm: "2026-12-08T12:00:00.000Z",
  colunas: [...COLUNAS_DO_INDICE],
  itens: [
    ["Depoimento Unyque Pro braço.mp4", "2025", "Vertical", "Unyque PRO", 62.4, "1AbcdefghijKLMNOP", "aa11bb22cc33.jpg", 52_000_000, "", [[3, "O Unique Pro trata a flacidez do braço"], [40, "Resultado em quatro sessões"]]],
    ["Institucional 2023.mp4", "2023", "Horizontal", "Institucional e campanhas", 120, "1Zyxwvutsrqponmlk", "dd44ee55ff66.jpg", 1_500_000_000, "lipedema e celulite", [], "", "", "Contourline apresenta a nova sede", "Tour pela fábrica em Itajaí.", "institucional fabrica sede"],
    ["HiPro procedimento.mp4", "2026", "Vertical", "HiPro", 30, "", "", 0, "", [[1, "O Hi Pro no abdômen"]]],
    ["80 dias após a sessão.mp4", "2025", "Vertical", "Sem equipamento no nome", 15, "1Qwertyuiopasdfgh", "", 0, "", [], "Comparação antes e depois em close dos olhos.", "Comparação antes e depois em close dos olhos. rosto tarja pixelada"],
  ],
}
const lista = prepararAcervo(lerIndice(indice))

describe("busca do acervo", () => {
  it("unifica as grafias dos equipamentos e tira acento", () => {
    expect(normalizar("Unique PRO")).toBe("unyque pro")
    expect(normalizar("Hi-Pro e Tri Lift")).toBe("hipro e trilift")
    expect(normalizar("X-Erf, abdômen")).toBe("xerf abdomen")
  })

  it("aspas viram um termo só e palavras vazias saem", () => {
    expect(termosDaBusca('flacidez do "unique pro"')).toEqual([["flaci", "flacidez", "flacid"], ["unyque pro"]])
  })

  it("termo curto só casa palavra inteira; longo casa começo de palavra", () => {
    expect(contem("procedimento estetico", "pro")).toBe(false)
    expect(contem("unyque pro", "pro")).toBe(true)
    expect(contem("flacidez no braco", "flacid")).toBe(true)
  })

  it("acha pela fala e devolve o trecho com o segundo", () => {
    const r = buscarNoAcervo(lista, "flacidez", {}, "relevancia")
    expect(r.map((x) => x.video.nome)).toEqual(["Depoimento Unyque Pro braço.mp4"])
    expect(r[0].trechos).toEqual([{ segundos: 3, texto: "O Unique Pro trata a flacidez do braço" }])
  })

  it("acha pela legenda e pelo nome do equipamento escrito de outro jeito", () => {
    expect(buscarNoAcervo(lista, "lipedema", {}, "relevancia").map((x) => x.video.ano)).toEqual(["2023"])
    expect(buscarNoAcervo(lista, "hi pro", {}, "relevancia").map((x) => x.video.equipamento)).toEqual(["HiPro"])
  })

  it("cada palavra vira radical + sinônimos", () => {
    expect(radical("aplicacao")).toBe("aplica")
    expect(radical("bracos")).toBe("braco")
    expect(termosDaBusca("braços")).toEqual([["braco", "tchauzinho", "membros superiores"]])
  })

  it("entra quem cobre 60% do peso; o termo raro pesa mais e vem primeiro", () => {
    // Três termos de mesmo peso: cobrir dois (67%) basta, cobrir um (33%) não.
    expect(buscarNoAcervo(lista, "flacidez braço lipedema", {}, "relevancia").map((x) => x.video.ano)).toEqual(["2025"])
    // Termo que não aparece em vídeo nenhum é o mais raro e pesa mais que o resto.
    expect(buscarNoAcervo(lista, "flacidez joelho", {}, "relevancia")).toHaveLength(0)
  })

  it("sinônimo acha: barriga acha abdômen", () => {
    expect(buscarNoAcervo(lista, "barriga", {}, "relevancia").map((x) => x.video.equipamento)).toEqual(["HiPro"])
  })

  it("filtra e ordena: sem busca, mais novos primeiro", () => {
    expect(buscarNoAcervo(lista, "", {}, "relevancia").map((x) => x.video.ano)).toEqual(["2026", "2025", "2025", "2023"])
    expect(buscarNoAcervo(lista, "", { formato: "Horizontal" }, "relevancia")).toHaveLength(1)
    expect(buscarNoAcervo(lista, "", {}, "duracao")[0].video.duracao).toBe(120)
  })

  it("realce devolve pedaços, sem HTML", () => {
    expect(partesRealcadas("A <b>flacidez</b> some", ["flacid"])).toEqual([
      { texto: "A <b>", realce: false }, { texto: "flacidez", realce: true }, { texto: "</b> some", realce: false },
    ])
  })

  it("acha pela descrição da imagem e mostra 'Na imagem' só quando a fala não casou", () => {
    const r = buscarNoAcervo(lista, "antes e depois", {}, "relevancia")
    expect(r.map((x) => x.video.nome)).toEqual(["80 dias após a sessão.mp4"])
    expect(r[0].naImagem).toBe("Comparação antes e depois em close dos olhos.")
    expect(buscarNoAcervo(lista, "tarja", {}, "relevancia")[0].naImagem).toBe("Comparação antes e depois em close dos olhos.")
    expect(buscarNoAcervo(lista, "flacidez", {}, "relevancia")[0].naImagem).toBeNull()
  })

  it("plural só perde o s com mais de 5 letras", () => {
    expect(radical("antes")).toBe("antes")
    expect(radical("rugas")).toBe("rugas")
    expect(radical("bracos")).toBe("braco")
  })

  it("título, sinopse e palavras-chave: título no lugar do nome, e tudo buscável", () => {
    const inst = lerIndice(indice).find((v) => v.ano === "2023")!
    expect(inst.titulo).toBe("Contourline apresenta a nova sede")
    expect(lerIndice(indice)[0].titulo).toBe("Depoimento Unyque Pro braço")
    expect(buscarNoAcervo(lista, "fábrica", {}, "relevancia").map((x) => x.video.ano)).toEqual(["2023"])
    expect(buscarNoAcervo(lista, "itajai", {}, "relevancia").map((x) => x.video.ano)).toEqual(["2023"])
    expect(buscarNoAcervo(lista, "", {}, "nome")[0].video.titulo).toBe("80 dias após a sessão")
  })

  it("realça palavra com acento separado da letra (nome de arquivo do Mac)", () => {
    const nfd = "Aplicação no braço".normalize("NFD")
    expect(partesRealcadas(nfd, termosDaBusca("braço")).filter((p) => p.realce).map((p) => p.texto.normalize("NFC"))).toEqual(["braço"])
  })

  it("links do Drive só com ID válido", () => {
    expect(linkParaBaixar("1AbcdefghijKLMNOP")).toBe("https://drive.usercontent.google.com/download?id=1AbcdefghijKLMNOP&export=download&confirm=t")
    expect(linkParaVer("1AbcdefghijKLMNOP", 40)).toBe("https://drive.google.com/file/d/1AbcdefghijKLMNOP/view?t=39")
    expect(linkParaBaixar("")).toBeNull()
    expect(linkParaBaixar('x" onclick="')).toBeNull()
  })

  it("recusa índice de formato desconhecido", () => {
    expect(() => lerIndice({ ...indice, versao: 2 as 1 })).toThrow()
  })
})

describe("acesso ao acervo", () => {
  it("é módulo por empresa, desligado por padrão, cobrindo tela e API", () => {
    expect(PADRAO_MODULOS.acervo).toBe(false)
    expect(moduloDaRota("/acervo")).toBe("acervo")
    expect(moduloDaRota("/api/acervo/miniaturas")).toBe("acervo")
    expect(moduloDaRota("/biblioteca/acervo")).toBeNull()
  })

  it("videomaker não vê; o resto da empresa vê; sem papel, não vê", () => {
    expect(papelVeAcervo("videomaker")).toBe(false)
    expect(papelVeAcervo(null)).toBe(false)
    for (const p of ["admin", "gestor", "editor", "solicitante"]) expect(papelVeAcervo(p)).toBe(true)
  })

  it("só aceita nome de miniatura no formato do script", () => {
    expect(MINIATURA_VALIDA.test("aa11bb22cc33.jpg")).toBe(true)
    expect(MINIATURA_VALIDA.test("../indice.json")).toBe(false)
    expect(MINIATURA_VALIDA.test("aa11/../x.jpg")).toBe(false)
  })
})
