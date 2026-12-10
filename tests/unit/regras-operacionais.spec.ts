import { describe,it,expect } from "vitest"
import { regrasDemanda,lembreteVigente,cobrancaValida,ehGravacaoExterna } from "@/lib/regras-operacionais"
describe("regras puras O04",()=>{
  it.each([8,14,22])("lembrete às %ih respeita minutos e cron atrasado",hora=>{
    const inicio=new Date(`2026-09-29T${String(hora).padStart(2,"0")}:00:00-03:00`)
    const e={inicio,lembreteMinutos:180,status:"confirmado" as const}
    expect(lembreteVigente(e,new Date(+inicio-181*60000))).toBe(false)
    expect(lembreteVigente(e,new Date(+inicio-180*60000))).toBe(true)
    expect(lembreteVigente(e,new Date(+inicio-10*60000))).toBe(true)
    expect(lembreteVigente(e,inicio)).toBe(false)
    expect(lembreteVigente({...e,status:"cancelado"},new Date(+inicio-60000))).toBe(false)
  })
  it("encerra atraso/parada e limita ausência de final ao audiovisual finalizado",()=>{
    const agora=new Date("2026-09-29T15:00:00Z")
    const d={statusInterno:"editando" as const,statusVisivel:"edicao" as const,area:"audiovisual" as const,updatedAt:new Date("2026-09-01"),dataLimite:new Date("2026-09-28"),linkFinal:null,dataCaptacao:null}
    expect(regrasDemanda(d,false,agora)).toEqual(["prazo_vencido","sem_movimento"])
    expect(regrasDemanda({...d,statusVisivel:"finalizado"},false,agora)).toEqual(["sem_final"])
    expect(regrasDemanda({...d,statusVisivel:"finalizado",area:"design"},false,agora)).toEqual([])
    expect(regrasDemanda({...d,statusVisivel:"finalizado"},true,agora)).toEqual([])
  })
  it("aprovado pelo cliente (Para Postar) não cobra mais prazo nem movimento de quem produz",()=>{
    const agora=new Date("2026-09-29T15:00:00Z")
    const d={statusInterno:"aprovado" as const,statusVisivel:"para_postar" as const,area:"audiovisual" as const,updatedAt:new Date("2026-09-01"),dataLimite:new Date("2026-09-28"),linkFinal:"https://x.invalid/v.mp4",dataCaptacao:null}
    expect(regrasDemanda(d,true,agora)).toEqual([])
    expect(regrasDemanda({...d,statusInterno:"postagem_pendente"},true,agora)).toEqual([])
    expect(regrasDemanda({...d,dataLimite:new Date("2026-09-30")},true,agora)).toEqual([])
    // Ajuste pedido depois da aprovação: a produção reabre e o prazo volta a valer.
    expect(regrasDemanda({...d,statusInterno:"ajuste_solicitado",statusVisivel:"aprovacao"},true,agora)).toEqual(["prazo_vencido","sem_movimento"])
  })
  it("cobrança só para NF pendente vencida, nunca custo pago ou contestado",()=>{
    const c={pago:false,statusPagamento:"pendente_nf" as const,dataVencimento:new Date("2026-09-29")},agora=new Date("2026-09-29T15:00Z")
    expect(cobrancaValida(c,agora)).toBe(true)
    expect(cobrancaValida({...c,pago:true},agora)).toBe(false)
    expect(cobrancaValida({...c,statusPagamento:"pago"},agora)).toBe(false)
    expect(cobrancaValida({...c,statusPagamento:"contestado"},agora)).toBe(false)
    expect(cobrancaValida({...c,dataVencimento:new Date("2026-09-30")},agora)).toBe(false)
  })
  it("gravação externa: tipo de gravação, pedido de cobertura ou departamento eventos",()=>{
    expect(ehGravacaoExterna({tipoGravacao:"entrega_equipamento"})).toBe(true)
    expect(ehGravacaoExterna({tipoVideo:"cobertura_evento",departamento:"marketing"})).toBe(true)
    expect(ehGravacaoExterna({tipoVideo:"reels",departamento:"eventos"})).toBe(true)
    expect(ehGravacaoExterna({tipoGravacao:null,tipoVideo:"reels",departamento:"marketing"})).toBe(false)
    expect(ehGravacaoExterna({})).toBe(false)
  })
})
