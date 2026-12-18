import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getOrgId } from "@/lib/org"

// GET — as marcas de vídeo institucional DESTA empresa (Equipamento |
// Institucional na Nova Demanda). Os nomes são os das pastas do Drive.
export async function GET() {
  const session = await auth().catch(() => null)
  if (!session?.user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 })
  const organizacaoId = await getOrgId(session)
  if (!organizacaoId) return NextResponse.json([])
  const marcas = await prisma.marca.findMany({
    where: { organizacaoId, ativo: true },
    orderBy: { nome: "asc" },
    select: { id: true, nome: true, pastaDrive: true },
  })
  return NextResponse.json(marcas)
}
