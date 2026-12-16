import { createHash } from "node:crypto"
import type { Demanda, Evento, CustoVideomaker, Prisma } from "@prisma/client"
import { dataCalendario, dataEmSaoPaulo, somarDias } from "@/lib/datas"
import { regrasDaGravacao, type RegraDaGravacao } from "@/lib/avisos-gravacao-textos"
import { ehSolicitacaoDeCobertura } from "@/lib/job-fase"
import { cobrancaLigadaNaEmpresa, etapaDaCobranca, etapaDaRegra } from "@/lib/cobranca-solicitante-regra"
import { trabalhoDoExecutorAberto } from "@/lib/entrega-executor"

export const VERSAO_REGRAS = 1
export const hashRegra = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex")
export type RegraDemanda = "prazo_vencido" | "prazo_proximo" | "sem_movimento" | "aprovacao_pendente" | "sem_final" | "captacao"
type DemandaRegra = Pick<Demanda,"statusInterno"|"statusVisivel"|"updatedAt"|"dataLimite"|"area"|"linkFinal"|"dataCaptacao">
/**
 * Produção em aberto: o que ainda pode cobrar prazo, falta de movimento ou
 * captação de quem produz. Aprovado pelo cliente (Para Postar) já saiu da
 * responsabilidade da produção (Giovani, 10/12/2026): a postagem tem a
 * cobrança dela, a quem pediu (lib/cobranca-solicitante.ts).
 * Entregue aguardando aprovação também (16/12/2026): a vez é de quem aprova,
 * cobrado pela mesma rotina (etapa "aprovar"); o prazo e o "sem movimento" não
 * vão mais para o videomaker e o editor (lib/entrega-executor.ts).
 */
export function demandaAberta(d: Pick<Demanda,"statusInterno"|"statusVisivel">) {
  return trabalhoDoExecutorAberto(d) && !["encerrado","expirado","videomaker_recusou","postado","entregue_cliente"].includes(d.statusInterno)
}
export function regrasDemanda(d: DemandaRegra, temArquivoFinal: boolean, agora: Date): RegraDemanda[] {
  const regras: RegraDemanda[] = [], aberta = demandaAberta(d), hoje = dataEmSaoPaulo(agora)
  const prazo = d.dataLimite && dataCalendario(d.dataLimite)
  if (aberta && prazo && prazo < hoje) regras.push("prazo_vencido")
  if (aberta && prazo && prazo >= hoje && prazo <= somarDias(hoje,1)) regras.push("prazo_proximo")
  if (aberta && agora.getTime()-d.updatedAt.getTime() >= 3*86400_000) regras.push("sem_movimento")
  if (aberta && ["aguardando_aprovacao_interna","urgencia_pendente_aprovacao"].includes(d.statusInterno)) regras.push("aprovacao_pendente")
  if (d.area === "audiovisual" && d.statusVisivel === "finalizado" && !d.linkFinal?.trim() && !temArquivoFinal) regras.push("sem_final")
  if (aberta && d.dataCaptacao && d.dataCaptacao > agora && d.dataCaptacao.getTime()-agora.getTime() <= 86400_000) regras.push("captacao")
  return regras
}
/**
 * Gravação Externa tem os avisos dela (lib/avisos-gravacao-textos.ts, tabela
 * aprovada em 29/10/2026), pela rotina "gravacoes": o videomaker recebe só a
 * véspera, a colinha, a cobrança do material e o pagamento. As regras de
 * demanda acima (prazo, sem atualização, captação) continuam como alerta na
 * central, mas não viram WhatsApp para ela.
 */
export const ehGravacaoExterna = (d: { tipoGravacao?: string | null; tipoVideo?: string | null; departamento?: string | null }) =>
  !!d.tipoGravacao || ehSolicitacaoDeCobertura(d)
export const revisaoEvento = (e: Evento) => hashRegra([e.inicio,e.fim,e.lembreteMinutos,e.usuarioId,e.editorId,e.videomakerId,e.status,e.titulo,e.local,e.privado])
export function lembreteVigente(e: Pick<Evento,"inicio"|"lembreteMinutos"|"status">, agora: Date) {
  return ["agendado","confirmado"].includes(e.status) && e.inicio > agora &&
    e.inicio.getTime()-Math.max(0,e.lembreteMinutos)*60000 <= agora.getTime()
}
/** Custo é uma obrigação da empresa com o profissional. Cobrar apenas NF pendente, nunca pagamento do credor. */
export function cobrancaValida(c: Pick<CustoVideomaker,"pago"|"statusPagamento"|"dataVencimento">, agora: Date) {
  return !c.pago && c.statusPagamento === "pendente_nf" && !!c.dataVencimento && dataCalendario(c.dataVencimento)! <= dataEmSaoPaulo(agora)
}
/** `arte`: família da arte do aviso (lib/avisos-arte.ts), quando depende dos números do dia. Fora da chave. */
/** `solicitante`: a cobrança diária a quem pediu (lib/cobranca-solicitante.ts); revisão = "<dia>:<vez>". */
export type ContextoRegra = { tipo: "demanda"|"evento"|"custo"|"gestor"|"gravacao"|"solicitante"; id: string; revisao: string; regra: string; arte?: string }
export async function contextoRegraValido(tx: Prisma.TransactionClient, org: string, c: ContextoRegra, agora: Date) {
  const empresa = await tx.organizacao.findUnique({where:{id:org},select:{ativo:true,ambienteTeste:true}})
  if (!empresa?.ativo || empresa.ambienteTeste) return false
  if (c.tipo === "demanda") {
    const d = await tx.demanda.findFirst({where:{id:c.id,organizacaoId:org},include:{arquivos:{where:{tipoArquivo:"final"},select:{id:true},take:1}}})
    // Aviso de demanda já na fila não sai para gravação externa (ver ehGravacaoExterna).
    return !!d && !ehGravacaoExterna(d) && d.updatedAt.toISOString() === c.revisao && regrasDemanda(d,d.arquivos.length>0,agora).includes(c.regra as RegraDemanda)
  }
  if (c.tipo === "evento") {
    const e = await tx.evento.findFirst({where:{id:c.id,organizacaoId:org}})
    return !!e && revisaoEvento(e) === c.revisao && lembreteVigente(e,agora)
  }
  if (c.tipo === "custo") {
    const custo = await tx.custoVideomaker.findFirst({where:{id:c.id,organizacaoId:org}})
    return !!custo && custo.updatedAt.toISOString() === c.revisao && cobrancaValida(custo,agora)
  }
  if (c.tipo === "gravacao") {
    // Avisos de calendário das Gravações Externas: valem no dia em que foram
    // criados e só se a regra ainda vale (o material pode ter chegado).
    if (c.revisao !== dataEmSaoPaulo(agora)) return false
    const d = await tx.demanda.findFirst({where:{id:c.id,organizacaoId:org},select:{codigo:true,titulo:true,statusInterno:true,dataCaptacao:true,dataEvento:true,videomakerId:true}})
    if (!d) return false
    const custo = await tx.custoVideomaker.findFirst({where:{organizacaoId:org,demandaId:c.id,statusPagamento:"nf_enviada",pago:false},select:{updatedAt:true}})
    return regrasDaGravacao(d, c.revisao, custo ? dataEmSaoPaulo(custo.updatedAt) : null).includes(c.regra as RegraDaGravacao)
  }
  if (c.tipo === "solicitante") {
    // Vale no dia em que foi agendada, com o card ainda na coluna cobrada e a
    // cobrança ainda ligada: aprovou, postou ou desligaram, não sai.
    if (c.revisao.split(":")[0] !== dataEmSaoPaulo(agora)) return false
    const d = await tx.demanda.findFirst({where:{id:c.id,organizacaoId:org},select:{statusInterno:true,tipoGravacao:true,tipoVideo:true,departamento:true}})
    const etapa = d && etapaDaCobranca(d.statusInterno)
    return !!d && !!etapa && etapa === etapaDaRegra(c.regra) && !ehGravacaoExterna(d) && await cobrancaLigadaNaEmpresa(tx,org)
  }
  if (c.tipo === "gestor") {
    const membro = await tx.usuarioOrganizacao.findFirst({where:{organizacaoId:org,usuarioId:c.id,papel:{in:["admin","gestor"]},usuario:{status:"ativo"}}})
    return !!membro && c.revisao === dataEmSaoPaulo(agora)
  }
  return false
}
