import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAcesso } from "@/lib/acesso"
import { comOrg } from "@/lib/org-contexto"
import { registrarAuditoria, correlacaoAuditoria } from "@/lib/auditoria"
import { tipoConteudoDe } from "@/lib/growth-conteudo"

type Params = { params: Promise<{ chave: string }> }

const NAO_ENCONTRADO = () => NextResponse.json({ error: "Tipo não encontrado" }, { status: 404 })

// PATCH /api/growth/tipos/[chave] — esconde ou mostra um tipo. body: { oculto }.
// Vale para o catálogo (grava a escolha da empresa) e para os próprios. Tipo
// próprio de outra empresa não existe aqui: 404.
export async function PATCH(req: NextRequest, { params }: Params) {
  const acesso = await requireAcesso("gerenciarDesigners")
  if (acesso instanceof NextResponse) return acesso
  const { organizacaoId } = acesso
  const { chave } = await params

  const body = await req.json().catch(() => ({}))
  if (typeof body?.oculto !== "boolean") {
    return NextResponse.json({ error: "Informe se o tipo fica escondido (oculto: true/false)." }, { status: 400 })
  }
  const oculto: boolean = body.oculto
  const doCatalogo = !!tipoConteudoDe(chave)

  const ok = await comOrg(organizacaoId, () => prisma.$transaction(async (tx) => {
    if (doCatalogo) {
      await tx.tipoDemandaGrowth.upsert({
        where: { organizacaoId_chave: { organizacaoId, chave } },
        create: { organizacaoId, chave, oculto },
        update: { oculto },
      })
    } else {
      const { count } = await tx.tipoDemandaGrowth.updateMany({
        where: { organizacaoId, chave, proprio: true, excluido: false }, data: { oculto },
      })
      if (count === 0) return false
    }
    await registrarAuditoria(tx, acesso, {
      acao: "configuracao.alterada", recurso: "tipo_demanda_growth", recursoId: chave,
      correlationId: correlacaoAuditoria(), depois: { operacao: "editar", ativo: !oculto },
    })
    return true
  }))
  if (!ok) return NAO_ENCONTRADO()
  return NextResponse.json({ ok: true, oculto })
}

// DELETE /api/growth/tipos/[chave] — exclui um tipo PRÓPRIO. O do catálogo só
// se esconde. A linha fica marcada como excluída: os cards antigos continuam
// mostrando o nome, e criar o mesmo nome de novo traz o tipo de volta.
export async function DELETE(_req: NextRequest, { params }: Params) {
  const acesso = await requireAcesso("gerenciarDesigners")
  if (acesso instanceof NextResponse) return acesso
  const { organizacaoId } = acesso
  const { chave } = await params

  if (tipoConteudoDe(chave)) {
    return NextResponse.json({ error: "Tipos padrão não se excluem; esconda-o da lista." }, { status: 400 })
  }

  const ok = await comOrg(organizacaoId, () => prisma.$transaction(async (tx) => {
    const { count } = await tx.tipoDemandaGrowth.updateMany({
      where: { organizacaoId, chave, proprio: true, excluido: false }, data: { excluido: true, oculto: false },
    })
    if (count === 0) return false
    await registrarAuditoria(tx, acesso, {
      acao: "configuracao.alterada", recurso: "tipo_demanda_growth", recursoId: chave,
      correlationId: correlacaoAuditoria(), depois: { operacao: "excluir", ativo: false },
    })
    return true
  }))
  if (!ok) return NAO_ENCONTRADO()
  return NextResponse.json({ ok: true })
}
