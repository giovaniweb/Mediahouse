// Equipamento | Institucional (16/12/2026).
//
// Nem todo vídeo é de um equipamento: há o de evento ou de marca (o congresso
// em Paris, a borboleta da Body Health chegando em Paris). A demanda guarda do
// que ela é (`foco`) e, quando institucional, a marca — um Fabricante da
// empresa, o mesmo cadastro da tela de Produtos.
//
// Sem import de runtime: vai para o navegador.

export type Foco = "equipamento" | "institucional"

export const FOCOS: { id: Foco; nome: string }[] = [
  { id: "equipamento", nome: "Equipamento" },
  { id: "institucional", nome: "Institucional" },
]

/** Demanda antiga não tem foco: era de equipamento. */
export function focoDe(valor: string | null | undefined): Foco {
  return valor === "institucional" ? "institucional" : "equipamento"
}

/**
 * O que a ficha e o card mostram no lugar do equipamento: "Institucional ·
 * Body Health". Null quando é de equipamento (aí aparecem os produtos).
 */
export function rotuloInstitucional(d: { foco?: string | null; marca?: { nome: string } | null }): string | null {
  if (focoDe(d.foco) !== "institucional") return null
  return d.marca?.nome ? `Institucional · ${d.marca.nome}` : "Institucional"
}

/**
 * Os campos do pedido: em institucional vai a marca e nenhum equipamento; em
 * equipamento, os equipamentos e nada de marca. Empresa sem marca cadastrada
 * não vê a escolha, e o pedido sai como sempre saiu (sem foco).
 */
export function camposDoFoco(foco: Foco, marcaId: string, produtoIds: string[], temMarcas: boolean) {
  if (!temMarcas) return { produtoIds }
  return foco === "institucional"
    ? { foco, marcaId, produtoIds: [] as string[] }
    : { foco, produtoIds }
}

/**
 * O erro do bloco, ou null. Institucional pede a marca; equipamento pede ao
 * menos um equipamento só quando o formulário exige (`equipamentoObrigatorio`)
 * e a empresa tem o que escolher.
 */
export function erroDoFoco(
  foco: Foco, marcaId: string, produtoIds: string[],
  o: { temMarcas: boolean; temProdutos: boolean; equipamentoObrigatorio: boolean },
): { campo: "marcaId" | "produtoIds"; mensagem: string } | null {
  if (o.temMarcas && foco === "institucional") {
    return marcaId ? null : { campo: "marcaId", mensagem: "Escolha a marca" }
  }
  if (o.equipamentoObrigatorio && o.temProdutos && produtoIds.length === 0) {
    return { campo: "produtoIds", mensagem: "Selecione ao menos um equipamento/produto" }
  }
  return null
}
