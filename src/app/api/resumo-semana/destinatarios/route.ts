import { randomUUID } from "node:crypto"
import { NextResponse, type NextRequest } from "next/server"
import { requireAcesso } from "@/lib/acesso"
import { comOrg } from "@/lib/org-contexto"
import { prisma } from "@/lib/prisma"
import { moduloAtivo } from "@/lib/modulos-org"
import { registrarAuditoria } from "@/lib/auditoria"
import { telefoneCompleto } from "@/lib/whatsapp-identidade"
import { AREAS_DO_RESUMO, destinatariosDoResumo } from "@/lib/resumo-semana-envio"
import type { AreaDoResumo } from "@/lib/resumo-semana"

// /api/resumo-semana/destinatarios — quem recebe o relatório de sexta, por
// departamento. GET: o estado do módulo, quem recebe hoje (a escolha ou o
// padrão) e quem pode ser escolhido. PUT { area, usuarioIds }: troca a escolha
// do departamento; lista vazia volta ao padrão (admin e gestores da área).
//
// Só admin ou gestor da empresa ativa, e só admin ou gestor pode RECEBER: a
// imagem mostra números da empresa inteira, os mesmos da página do resumo.

const GESTAO = ["admin", "gestor"] as const

async function gestaoDaEmpresa(org: string) {
  const vinculos = await prisma.usuarioOrganizacao.findMany({
    where: { organizacaoId: org, papel: { in: [...GESTAO] }, usuario: { status: "ativo" } },
    select: { papel: true, usuario: { select: { id: true, nome: true, telefone: true } } },
    orderBy: { usuario: { nome: "asc" } },
  })
  return vinculos.map((v) => ({ usuarioId: v.usuario.id, nome: v.usuario.nome, papel: v.papel, temTelefone: !!telefoneCompleto(v.usuario.telefone) }))
}

export async function GET() {
  const acesso = await requireAcesso()
  if (acesso instanceof NextResponse) return acesso
  if (!(GESTAO as readonly string[]).includes(acesso.papel)) return NextResponse.json({ error: "Sem permissão" }, { status: 403 })
  const org = acesso.organizacaoId
  const dados = await comOrg(org, async () => {
    const [ligado, temGrowth, candidatos] = await Promise.all([moduloAtivo(org, "resumo"), moduloAtivo(org, "growth"), gestaoDaEmpresa(org)])
    const areas = AREAS_DO_RESUMO.filter((a) => a !== "growth" || temGrowth)
    const porArea = await Promise.all(areas.map(async (area) => ({ area, ...(await destinatariosDoResumo(org, area)) })))
    return { ligado, areas: porArea, candidatos }
  })
  return NextResponse.json(dados, { headers: { "Cache-Control": "private, no-store" } })
}

export async function PUT(req: NextRequest) {
  const acesso = await requireAcesso()
  if (acesso instanceof NextResponse) return acesso
  if (!(GESTAO as readonly string[]).includes(acesso.papel)) return NextResponse.json({ error: "Sem permissão" }, { status: 403 })
  const corpo = await req.json().catch(() => null) as { area?: unknown; usuarioIds?: unknown } | null
  const area = corpo?.area
  const ids = corpo?.usuarioIds
  if (area !== "audiovisual" && area !== "growth") return NextResponse.json({ error: "Departamento inválido" }, { status: 400 })
  if (!Array.isArray(ids) || ids.length > 20 || !ids.every((i) => typeof i === "string" && i.length > 0 && i.length <= 64)) {
    return NextResponse.json({ error: "Lista de pessoas inválida" }, { status: 400 })
  }
  const usuarioIds = [...new Set(ids as string[])]
  const org = acesso.organizacaoId
  const r = await comOrg(org, async () => {
    if (area === "growth" && !(await moduloAtivo(org, "growth"))) return "sem_growth" as const
    const validos = new Set((await gestaoDaEmpresa(org)).map((c) => c.usuarioId))
    if (usuarioIds.some((id) => !validos.has(id))) return "fora" as const
    await prisma.$transaction(async (tx) => {
      await tx.resumoSemanalDestinatario.deleteMany({ where: { organizacaoId: org, area } })
      if (usuarioIds.length) {
        await tx.resumoSemanalDestinatario.createMany({
          data: usuarioIds.map((usuarioId) => ({ organizacaoId: org, area: area as AreaDoResumo, usuarioId, criadoPorId: acesso.usuarioId })),
        })
      }
      await registrarAuditoria(tx, acesso, {
        acao: "configuracao.alterada", recurso: "resumo_semanal", recursoId: area, correlationId: randomUUID(),
        depois: { operacao: "editar", alterados: usuarioIds.length },
      })
    })
    return destinatariosDoResumo(org, area)
  })
  if (r === "sem_growth") return NextResponse.json({ error: "O módulo Growth está desligado" }, { status: 404 })
  if (r === "fora") return NextResponse.json({ error: "Só admin ou gestor ativo da empresa pode receber o relatório" }, { status: 400 })
  return NextResponse.json({ area, ...r })
}
