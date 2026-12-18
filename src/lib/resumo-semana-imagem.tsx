// A ficha do resumo da semana como imagem (PNG retrato, 1080×1350): a que vai
// no relatório de sexta pelo WhatsApp e a que a gestão vê e baixa na página.
//
// Mesmo caminho das artes dos avisos (lib/avisos-arte-imagem.tsx): next/og e a
// Montserrat da marca, lida de public/fonts. Separado de lib/resumo-semana.ts
// porque carrega next/og; a fila importa este módulo só na hora de mandar.
import { ImageResponse } from "next/og"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import type { FichaDaSemana } from "@/lib/resumo-semana"
import { NOME_DA_AREA, comparacao } from "@/lib/resumo-semana-texto"
import { intervaloDaSemana } from "@/lib/semana"

export const LARGURA_RESUMO = 1080
export const ALTURA_RESUMO = 1350

const COR = {
  fundo: "#0f1117", caixa: "#171a23", borda: "#2a2d3a", texto: "#f2f2f7", apagado: "#a0a4b8",
  sobe: "#77dab8", desce: "#ff9baf", espera: "#f3c57c", marca: "#8f9bff",
}
// As cores das colunas, na ordem do quadro — as mesmas da ficha na página.
const CORES = ["#8f93a8", "#7cc4f3", "#8f9bff", "#b39aff", "#f3c57c", "#77dab8", "#ff9baf"]

const num = (n: number) => n.toLocaleString("pt-BR")

async function fontes() {
  const ler = (peso: number) => readFile(join(process.cwd(), `public/fonts/montserrat/montserrat-${peso}.ttf`))
  const [r, s, b] = await Promise.all([ler(400), ler(600), ler(700)])
  return [
    { name: "Montserrat", data: r, weight: 400 as const, style: "normal" as const },
    { name: "Montserrat", data: s, weight: 600 as const, style: "normal" as const },
    { name: "Montserrat", data: b, weight: 700 as const, style: "normal" as const },
  ]
}

function Caixa({ children, flex = 1, tom }: { children: React.ReactNode; flex?: number; tom?: string }) {
  return <div style={{
    display: "flex", flexDirection: "column", flex, padding: "16px 22px", background: COR.caixa,
    border: `2px solid ${tom ?? COR.borda}`, borderRadius: 20, minWidth: 0,
  }}>{children}</div>
}

function Numero({ valor, legenda, tom, tamanho = 56 }: { valor: string; legenda: string; tom?: string; tamanho?: number }) {
  return <Caixa tom={tom ? `${tom}55` : undefined}>
    <div style={{ display: "flex", fontSize: tamanho, fontWeight: 700, color: tom ?? COR.texto, lineHeight: 1 }}>{valor}</div>
    <div style={{ display: "flex", fontSize: 22, color: COR.apagado, marginTop: 8, lineHeight: 1.25 }}>{legenda}</div>
  </Caixa>
}

function Titulo({ children, nota }: { children: string; nota?: string }) {
  return <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14 }}>
    <div style={{ display: "flex", fontSize: 26, fontWeight: 600, color: COR.texto }}>{children}</div>
    {nota && <div style={{ display: "flex", fontSize: 22, color: COR.apagado }}>{nota}</div>}
  </div>
}

/** O desenho da ficha; `geradoEm` (ISO) vira o rodapé. */
export function desenhoDoResumo(f: FichaDaSemana) {
  const diff = f.entregues.total - f.entregues.anterior
  const tomDiff = diff > 0 ? COR.sobe : diff < 0 ? COR.desce : COR.apagado
  const max = Math.max(1, ...f.abertas.colunas.map((c) => c.demandas))
  const espera = f.aguardandoCliente
  const gerado = new Date(f.geradoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
  const linhaBarras = f.abertas.colunas.length > 5 ? 34 : 48

  return (
    <div style={{
      width: "100%", height: "100%", display: "flex", flexDirection: "column", background: COR.fundo,
      color: COR.texto, fontFamily: "Montserrat", padding: "56px 64px 44px",
    }}>
      {/* Cabeçalho */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 26, color: COR.marca, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase" }}>Resumo da semana</div>
          <div style={{ display: "flex", fontSize: 76, fontWeight: 700, lineHeight: 1.05, marginTop: 6 }}>{NOME_DA_AREA[f.area]}</div>
        </div>
        <div style={{ display: "flex", fontSize: 32, color: COR.apagado, fontWeight: 600, marginBottom: 10 }}>{intervaloDaSemana(f.semana)}</div>
      </div>

      {/* Entregues */}
      <div style={{ display: "flex", alignItems: "center", marginTop: 28, padding: "14px 32px", background: COR.caixa, border: `2px solid ${COR.borda}`, borderRadius: 24 }}>
        <div style={{ display: "flex", fontSize: 140, fontWeight: 700, lineHeight: 1, letterSpacing: -4 }}>{num(f.entregues.total)}</div>
        <div style={{ display: "flex", flexDirection: "column", marginLeft: 36 }}>
          <div style={{ display: "flex", fontSize: 38, fontWeight: 600 }}>{f.entregues.total === 1 ? "entregue (aprovado)" : "entregues (aprovados)"}</div>
          <div style={{ display: "flex", marginTop: 14 }}>
            <div style={{ display: "flex", fontSize: 26, fontWeight: 600, color: tomDiff, padding: "8px 16px", border: `2px solid ${tomDiff}66`, borderRadius: 999 }}>{comparacao(f.entregues.total, f.entregues.anterior)}</div>
          </div>
        </div>
      </div>

      {/* Acumulado */}
      <div style={{ display: "flex", gap: 16, marginTop: 18 }}>
        {[
          { rotulo: "Na semana", entregues: f.entregues.total, criadas: f.movimento.criadas },
          { rotulo: `No mês · até ${intervaloDaSemana(f.acumulado.mes).split(" a ")[1]}`, entregues: f.acumulado.mes.entregues, criadas: f.acumulado.mes.criadas },
          { rotulo: "No ano", entregues: f.acumulado.ano.entregues, criadas: f.acumulado.ano.criadas },
        ].map((a) => <Caixa key={a.rotulo}>
          <div style={{ display: "flex", fontSize: 22, color: COR.apagado }}>{a.rotulo}</div>
          <div style={{ display: "flex", fontSize: 56, fontWeight: 700, lineHeight: 1, marginTop: 8 }}>{num(a.entregues)}</div>
          <div style={{ display: "flex", fontSize: 22, color: COR.apagado, marginTop: 6 }}>entregues</div>
          <div style={{ display: "flex", fontSize: 22, color: COR.apagado, marginTop: 2 }}>{num(a.criadas)} {a.criadas === 1 ? "criada" : "criadas"}</div>
        </Caixa>)}
      </div>

      {/* Movimento */}
      <div style={{ display: "flex", gap: 16, marginTop: 16 }}>
        <Numero valor={num(f.movimento.andaram)} legenda="andaram de coluna" tamanho={48} />
        <Numero valor={num(f.movimento.ajustes)} legenda={f.movimento.ajustes === 1 ? "pedido de ajuste" : "pedidos de ajuste"} tamanho={48} />
        {f.gravacoes && <Numero valor={num(f.gravacoes.feitas)} legenda={f.gravacoes.feitas === 1 ? "gravação externa feita" : "gravações externas feitas"} tamanho={48} />}
      </div>

      {/* Abertas agora */}
      <div style={{ display: "flex", flexDirection: "column", marginTop: 26, flex: 1 }}>
        <Titulo nota={`${num(f.abertas.total)} no total`}>Abertas agora</Titulo>
        {f.abertas.colunas.map((c, i) => <div key={c.id} style={{ display: "flex", alignItems: "center", height: linhaBarras }}>
          <div style={{ display: "flex", width: 210, fontSize: 24, color: COR.apagado }}>{c.label}</div>
          <div style={{ display: "flex", flex: 1, height: 16, background: COR.borda, borderRadius: 6 }}>
            <div style={{ display: "flex", width: `${Math.max(c.demandas ? 2 : 0, c.demandas / max * 100)}%`, height: 16, background: CORES[i % CORES.length], borderRadius: 6 }} />
          </div>
          <div style={{ display: "flex", width: 64, justifyContent: "flex-end", fontSize: 26, fontWeight: 600 }}>{num(c.demandas)}</div>
        </div>)}
      </div>

      {/* Atenção */}
      <div style={{ display: "flex", gap: 16, marginTop: 14 }}>
        <Numero valor={num(f.atrasadas)} legenda={f.atrasadas === 1 ? "atrasada agora" : "atrasadas agora"} tom={f.atrasadas ? COR.desce : undefined} tamanho={48} />
        <Numero
          valor={num(espera.total)}
          legenda={espera.maisAntigos[0] ? `aguardando o cliente (a mais antiga ${espera.maisAntigos[0].detalhe})` : "aguardando aprovação do cliente"}
          tom={espera.total ? COR.espera : undefined} tamanho={48}
        />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 22, fontSize: 20, color: COR.apagado }}>
        <div style={{ display: "flex" }}>Entregue = aprovado pelo cliente na semana</div>
        <div style={{ display: "flex" }}>NuFlow · {gerado}</div>
      </div>
    </div>
  )
}

/** O PNG da ficha. */
export async function pngDoResumo(f: FichaDaSemana): Promise<Buffer> {
  const resposta = new ImageResponse(desenhoDoResumo(f), { width: LARGURA_RESUMO, height: ALTURA_RESUMO, fonts: await fontes() })
  const png = Buffer.from(await resposta.arrayBuffer())
  if (!png.length) throw new Error("Imagem do resumo vazia")
  return png
}

export const nomeDoArquivo = (f: FichaDaSemana) => `resumo-${f.area}-${f.semana.de}.png`

/** No formato da Evolution (ImagemEnvio). */
export async function imagemDoResumo(f: FichaDaSemana) {
  return { base64: (await pngDoResumo(f)).toString("base64"), mimetype: "image/png" as const, nomeArquivo: nomeDoArquivo(f) }
}
