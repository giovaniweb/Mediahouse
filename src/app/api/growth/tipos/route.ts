import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAcesso } from "@/lib/acesso"
import { comOrg } from "@/lib/org-contexto"
import { registrarAuditoria, correlacaoAuditoria } from "@/lib/auditoria"
import {
  montarListaTipos, tiposVisiveis, rotulosDosTipos, validarNome, chaveDoNome, limparNome,
  MENSAGEM_ERRO_NOME,
} from "@/lib/growth-tipos"

// Tipos de demanda do Growth da empresa ativa (ver src/lib/growth-tipos.ts).
// Escolher é de todo mundo; criar, esconder e excluir é de quem gere a equipe
// criativa (gerenciarDesigners — a mesma permissão das linhas/projetos).

const SELECAO = { chave: true, label: true, proprio: true, oculto: true, excluido: true } as const

// GET /api/growth/tipos — a lista do campo Tipo.
// Quem pode editar recebe também os escondidos (marcados), para o modo
// "Editar lista"; quem só escolhe recebe só os visíveis.
export async function GET() {
  const acesso = await requireAcesso()
  if (acesso instanceof NextResponse) return acesso
  const { organizacaoId } = acesso
  const podeEditar = !!acesso.permissoes.gerenciarDesigners

  const linhas = await comOrg(organizacaoId, () =>
    prisma.tipoDemandaGrowth.findMany({ where: { organizacaoId }, select: SELECAO }))
  const todos = montarListaTipos(linhas)
  return NextResponse.json({
    tipos: podeEditar ? todos : tiposVisiveis(todos),
    rotulos: rotulosDosTipos(linhas),
    podeEditar,
  })
}

// POST /api/growth/tipos — cria um tipo próprio. body: { nome }.
// Um nome que já foi excluído volta (mesma chave, o histórico continua junto).
export async function POST(req: NextRequest) {
  const acesso = await requireAcesso("gerenciarDesigners")
  if (acesso instanceof NextResponse) return acesso
  const { organizacaoId, usuarioId } = acesso

  const body = await req.json().catch(() => ({}))
  const nome = limparNome(typeof body?.nome === "string" ? body.nome : "")
  const erro = validarNome(nome)
  if (erro) {
    return NextResponse.json({ error: MENSAGEM_ERRO_NOME[erro], campos: { nome: MENSAGEM_ERRO_NOME[erro] } },
      { status: erro === "reservado" ? 409 : 400 })
  }
  const chave = chaveDoNome(nome)

  const resultado = await comOrg(organizacaoId, () => prisma.$transaction(async (tx) => {
    const existente = await tx.tipoDemandaGrowth.findUnique({
      where: { organizacaoId_chave: { organizacaoId, chave } }, select: { id: true, excluido: true },
    })
    if (existente && !existente.excluido) return null
    const tipo = existente
      ? await tx.tipoDemandaGrowth.update({
          where: { id: existente.id }, data: { label: nome, excluido: false, oculto: false }, select: SELECAO,
        })
      : await tx.tipoDemandaGrowth.create({
          data: { organizacaoId, chave, label: nome, proprio: true, criadoPorId: usuarioId }, select: SELECAO,
        })
    await registrarAuditoria(tx, acesso, {
      acao: "configuracao.alterada", recurso: "tipo_demanda_growth", recursoId: chave,
      correlationId: correlacaoAuditoria(), depois: { operacao: "criar", ativo: true },
    })
    return tipo
  }))

  if (!resultado) {
    const msg = "Já existe um tipo com esse nome."
    return NextResponse.json({ error: msg, campos: { nome: msg } }, { status: 409 })
  }
  return NextResponse.json({ tipo: { key: resultado.chave, label: resultado.label, proprio: true, oculto: false } }, { status: 201 })
}
