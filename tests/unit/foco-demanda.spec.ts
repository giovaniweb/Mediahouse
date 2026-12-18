import { describe, expect, it } from "vitest"
import { camposDoFoco, erroDoFoco, focoDe, marcaDaDemanda, pastaDaMarca, rotuloInstitucional } from "@/lib/foco-demanda"
import { corpoDoNovoJob, type NovoJob } from "@/lib/gravacao"

describe("Equipamento | Institucional", () => {
  it("demanda antiga, sem foco, é de equipamento", () => {
    expect(focoDe(null)).toBe("equipamento")
    expect(focoDe(undefined)).toBe("equipamento")
    expect(focoDe("institucional")).toBe("institucional")
  })

  it("o card mostra a marca só no institucional", () => {
    expect(rotuloInstitucional({ foco: "institucional", marca: { nome: "Body Health" } })).toBe("Institucional · Body Health")
    expect(rotuloInstitucional({ foco: "institucional", marca: null })).toBe("Institucional")
    expect(rotuloInstitucional({ foco: "equipamento", marca: { nome: "Body Health" } })).toBeNull()
    expect(rotuloInstitucional({ foco: null })).toBeNull()
  })

  it("institucional manda a marca e nenhum equipamento; equipamento não manda marca", () => {
    expect(camposDoFoco("institucional", "m1", ["p1"], true)).toEqual({ foco: "institucional", marcaId: "m1", produtoIds: [] })
    expect(camposDoFoco("equipamento", "m1", ["p1"], true)).toEqual({ foco: "equipamento", produtoIds: ["p1"] })
  })

  it("empresa sem marca cadastrada manda o pedido como antes", () => {
    expect(camposDoFoco("institucional", "m1", ["p1"], false)).toEqual({ produtoIds: ["p1"] })
  })

  it("institucional pede a marca e dispensa o equipamento", () => {
    const o = { temMarcas: true, temProdutos: true, equipamentoObrigatorio: true }
    expect(erroDoFoco("institucional", "", [], o)).toEqual({ campo: "marcaId", mensagem: "Escolha a marca" })
    expect(erroDoFoco("institucional", "m1", [], o)).toBeNull()
    expect(erroDoFoco("equipamento", "", [], o)?.campo).toBe("produtoIds")
    expect(erroDoFoco("equipamento", "", ["p1"], o)).toBeNull()
  })

  it("no Growth o equipamento segue opcional", () => {
    const o = { temMarcas: true, temProdutos: true, equipamentoObrigatorio: false }
    expect(erroDoFoco("equipamento", "", [], o)).toBeNull()
  })

  it("empresa sem produto não fica presa no equipamento", () => {
    expect(erroDoFoco("equipamento", "", [], { temMarcas: false, temProdutos: false, equipamentoObrigatorio: true })).toBeNull()
  })
})

describe("Novo Job institucional", () => {
  const base: NovoJob = {
    tipo: "evento", cliente: "Congresso Paris", clienteTelefone: "", endereco: "Paris", data: "2027-01-20", hora: "10:00",
    temBrinde: false, brinde: "", levar: "", observacao: "", videomaker: "", acompanhante: null, linkBrutos: "",
    produtoIds: ["p1"],
  }

  it("vai com a marca e sem equipamento", () => {
    const corpo = corpoDoNovoJob({ ...base, foco: "institucional", marcaId: "m1" }, "2027-01-01")
    expect(corpo).toMatchObject({ foco: "institucional", marcaId: "m1", produtoIds: [] })
  })

  it("sem foco, igual ao de antes", () => {
    const corpo = corpoDoNovoJob(base, "2027-01-01")
    expect(corpo).toMatchObject({ produtoIds: ["p1"] })
    expect(corpo).not.toHaveProperty("foco")
    expect(corpo).not.toHaveProperty("marcaId")
  })
})

describe("marca do vídeo", () => {
  const bh = { id: "bh", nome: "Body Health" }
  const cl = { id: "cl", nome: "Contourline", pastaDrive: "Contourline Med" }
  const eq = (m: typeof bh | null) => ({ produto: { marca: m } })

  it("institucional usa a marca escolhida", () => {
    expect(marcaDaDemanda({ foco: "institucional", marca: bh, produtos: [eq(cl)] })).toBe(bh)
  })
  it("equipamento: sai sozinha quando todos são da mesma marca", () => {
    expect(marcaDaDemanda({ foco: "equipamento", produtos: [eq(cl), eq(cl)] })).toBe(cl)
    expect(marcaDaDemanda({ produtos: [eq(bh)] })).toBe(bh)
  })
  it("sem equipamento, sem marca ou marcas misturadas: não chuta", () => {
    expect(marcaDaDemanda({ foco: "equipamento", produtos: [] })).toBeNull()
    expect(marcaDaDemanda({ produtos: [eq(bh), eq(null)] })).toBeNull()
    expect(marcaDaDemanda({ produtos: [eq(bh), eq(cl)] })).toBeNull()
  })
  it("a pasta do Drive é o apelido, ou o nome", () => {
    expect(pastaDaMarca(cl)).toBe("Contourline Med")
    expect(pastaDaMarca(bh)).toBe("Body Health")
  })
})
