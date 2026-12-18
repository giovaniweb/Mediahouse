import { createHash, randomUUID } from "node:crypto"
import type { Prisma, SaidaWhatsapp } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { comOrg } from "@/lib/org-contexto"
import { encryptSecret, decryptSecret } from "@/lib/secret-crypto"
import { criarFila, enfileirar } from "@/lib/fila-duravel"
import { identidadeWhatsApp, telefoneCompleto, jidRecebidoVerificado } from "@/lib/whatsapp-identidade"
import { objeto, type ConteudoEntrada } from "@/lib/whatsapp-inbox-contrato"

import { contextoRegraValido, type ContextoRegra } from "@/lib/regras-operacionais"
import { artesLigadas, familiaDaSaida } from "@/lib/avisos-arte"
import { lerChaveDoResumo } from "@/lib/resumo-semana-texto"
import { categoriaDaSaida, demandaDaSaida, type CategoriaAviso } from "@/lib/avisos-categorias"
import { podeAvisar } from "@/lib/preferencias-aviso"
import { ambientePermite, etapaDaCobranca } from "@/lib/cobranca-solicitante-regra"

type Tx=Prisma.TransactionClient
const TIPO="whatsapp.saida"
const LOTE_ENVIOS=10,ORCAMENTO_MS=20_000,INTERVALO_ENVIOS_MS=1_000
export const hashTelefone=(telefone:string)=>createHash("sha256").update(telefone).digest("hex")
export async function destinoAutorizado(tx:Tx,organizacaoId:string,telefone:string) {
  const i=await identidadeWhatsApp(organizacaoId,telefone,tx)
  const destino=i.usuario ? {tipo:"usuario",id:i.usuario.id} : i.editor ? {tipo:"editor",id:i.editor.id} :
    i.videomaker ? {tipo:"videomaker",id:i.videomaker.id} : null
  return destino
}
/**
 * O cliente da gravação externa (29/10/2026) não é pessoa cadastrada, então
 * `destinoAutorizado` não o reconhece. Ele é destino só da própria gravação: o
 * número precisa ser o WhatsApp de cliente gravado nela, conferido na criação
 * e de novo no envio (destinoContinuaValido). Fora disso, nada muda.
 */
async function destinoCliente(tx:Tx,organizacaoId:string,demandaId:string,telefone:string) {
  const d=await tx.demanda.findFirst({where:{id:demandaId,organizacaoId},select:{clienteFinalTelefone:true}})
  return d && telefoneCompleto(d.clienteFinalTelefone)===telefone ? {tipo:"cliente",id:demandaId} : null
}
/**
 * "Enviar para um WhatsApp" (11/11/2026): o link de entrega ou de aprovação a
 * um número digitado na hora, de quem não é pessoa cadastrada (muitos cards não
 * têm o telefone de quem pediu). É a única porta para um número externo e vale
 * só para aquele envio: a rota (api/demandas/[id]/enviar-whatsapp), depois de
 * conferir quem pode mexer no card, grava um LogAutomacao
 * "whatsapp_envio_manual" com o hash do número; aqui o número só passa se esse
 * registro existe, é desta empresa, tem o mesmo hash e menos de 24h. Conferido
 * na criação e de novo no envio (destinoContinuaValido).
 */
export const AUTOMACAO_ENVIO_MANUAL="whatsapp_envio_manual"
export const VALIDADE_ENVIO_MANUAL_MS=24*3600_000
async function destinoEnvioManual(tx:Tx,organizacaoId:string,logId:string,telefone:string) {
  const log=await tx.logAutomacao.findFirst({where:{id:logId,automacao:AUTOMACAO_ENVIO_MANUAL,
    createdAt:{gt:new Date(Date.now()-VALIDADE_ENVIO_MANUAL_MS)},demanda:{organizacaoId}},select:{outputJson:true}})
  const hash=(log?.outputJson as {telefoneHash?:unknown}|null)?.telefoneHash
  return typeof hash==="string" && hash===hashTelefone(telefone) ? {tipo:"envio_manual",id:logId} : null
}
/**
 * A cobrança a quem pediu mandada à mão para outro número (link "cobranca")
 * vale enquanto o card estiver na etapa cobrada: aprovou ou postou antes de a
 * fila mandar, não sai (o link "foi postado" pode até já ter sido usado).
 */
async function envioManualAindaVale(tx:Tx,organizacaoId:string,logId:string) {
  const log=await tx.logAutomacao.findFirst({where:{id:logId,automacao:AUTOMACAO_ENVIO_MANUAL,demanda:{organizacaoId}},
    select:{outputJson:true,demanda:{select:{statusInterno:true}}}})
  const o=log?.outputJson as {link?:unknown;etapa?:unknown}|null
  if(o?.link!=="cobranca") return true
  return !!log?.demanda && etapaDaCobranca(log.demanda.statusInterno)===o.etapa
}
async function agendar(tx:Tx,s:SaidaWhatsapp,agendadoPara=new Date()) {
  await enfileirar(tx,{organizacaoId:s.organizacaoId,tipo:TIPO,referencia:s.id,
    chave:`${s.id}:${s.revisao}:${s.tentativas}`,payload:{revisao:s.revisao},agendadoPara,expiraEm:s.expiraEm})
}
/** Motivo gravado na saída que não saiu porque a pessoa desligou o aviso. */
export const MOTIVO_DESLIGADO="desligado_pela_pessoa"
/** Intenção + negócio no mesmo tx. Autoridade do produtor é validada na fronteira. */
export async function criarSaida(tx:Tx,e:{organizacaoId:string;chave:string;origem:"inbox"|"manual"|"legado"|"regra";regraContexto?:ContextoRegra;referencia:string;telefone:string;texto:string;expiraEm:Date;
  /** Só aviso manual ao cliente da gravação: o id dela (destinoCliente). */
  clienteDe?:string
  /** Só o "Enviar para um WhatsApp": o id do LogAutomacao que autoriza este número (destinoEnvioManual). */
  envioManual?:string
  /** Categoria do aviso (lib/avisos-categorias.ts), quando a chave não diz. Sem ela e sem chave conhecida, ninguém corta. */
  categoria?:CategoriaAviso|null
  /** O card do aviso, quando a referência não é ele. */
  demandaId?:string|null}) {
  const telefone=telefoneCompleto(e.telefone)
  if(!telefone || !e.texto.trim() || e.texto.length>4096 || !e.chave || e.chave.length>128 || !e.referencia || e.referencia.length>128 ||
    !Number.isFinite(e.expiraEm.getTime()) || e.expiraEm<=new Date()) throw new Error("Intenção de saída inválida")
  if(e.origem==="regra" && (!e.regraContexto || !await contextoRegraValido(tx,e.organizacaoId,e.regraContexto,new Date()))) throw new Error("Regra não vigente")
  let destino:{tipo:string;id:string}|null=null
  if(e.origem==="inbox") {
    const inbox=await tx.inboxWhatsapp.findFirst({where:{id:e.referencia,organizacaoId:e.organizacaoId,conteudoExpiraEm:{gt:new Date()}},select:{conteudoCifrado:true}})
    if(inbox?.conteudoCifrado) {
      const c=JSON.parse(decryptSecret(inbox.conteudoCifrado)) as ConteudoEntrada
      if(jidRecebidoVerificado(c.remoteJid,c.remoteJidAlt)?.telefone===telefone) destino={tipo:"inbox",id:e.referencia}
    }
  } else if(e.envioManual) {
    if(e.origem!=="manual") throw new Error("Envio manual só por origem manual")
    destino=await destinoEnvioManual(tx,e.organizacaoId,e.envioManual,telefone)
  } else if(e.clienteDe) {
    if(e.origem!=="manual") throw new Error("Cliente só por aviso manual")
    destino=await destinoCliente(tx,e.organizacaoId,e.clienteDe,telefone)
  } else destino=await destinoAutorizado(tx,e.organizacaoId,telefone)
  if(!destino) throw new Error("Destinatário não autorizado")
  // Avisos por pessoa (12/11/2026): o que a pessoa desligou não entra na fila.
  // Fica uma linha "cancelado / desligado_pela_pessoa", sem telefone nem texto,
  // para dar para conferir depois que o aviso existiu e não saiu.
  if(destino.tipo==="usuario") {
    const categoria=categoriaDaSaida({origem:e.origem,chave:e.chave,regraContexto:e.regraContexto,explicita:e.categoria})
    const demandaId=demandaDaSaida({origem:e.origem,chave:e.chave,referencia:e.referencia,regraContexto:e.regraContexto,demandaId:e.demandaId})
    if(categoria && !await podeAvisar(tx,{organizacaoId:e.organizacaoId,categoria,demandaId},destino.id,"whatsapp")) {
      await tx.saidaWhatsapp.createMany({data:{id:randomUUID(),organizacaoId:e.organizacaoId,chave:e.chave,origem:e.origem,referencia:e.referencia,
        regraContexto:e.regraContexto,destinatarioTipo:destino.tipo,destinatarioId:destino.id,telefoneHash:hashTelefone(telefone),
        estado:"cancelado",motivo:MOTIVO_DESLIGADO,expiraEm:e.expiraEm,conteudoExpiraEm:new Date()},skipDuplicates:true})
      return tx.saidaWhatsapp.findUniqueOrThrow({where:{organizacaoId_chave:{organizacaoId:e.organizacaoId,chave:e.chave}}})
    }
  }
  const id=randomUUID(),criado=await tx.saidaWhatsapp.createMany({data:{
    id,organizacaoId:e.organizacaoId,chave:e.chave,origem:e.origem,referencia:e.referencia,regraContexto:e.regraContexto,
    destinatarioTipo:destino.tipo,destinatarioId:destino.id,telefoneHash:hashTelefone(telefone),
    telefoneCifrado:encryptSecret(telefone),conteudoCifrado:encryptSecret(e.texto),
    expiraEm:e.expiraEm,conteudoExpiraEm:new Date(Date.now()+7*86400_000),
  },skipDuplicates:true})
  const s=await tx.saidaWhatsapp.findUniqueOrThrow({where:{organizacaoId_chave:{organizacaoId:e.organizacaoId,chave:e.chave}}})
  if(criado.count) await agendar(tx,s)
  return s
}
async function destinoContinuaValido(tx:Tx,s:SaidaWhatsapp,telefone:string,instanceId:string) {
  if(s.destinatarioTipo==="inbox") {
    const i=await tx.inboxWhatsapp.findFirst({where:{id:s.destinatarioId,organizacaoId:s.organizacaoId,instanceId,conteudoExpiraEm:{gt:new Date()}},select:{conteudoCifrado:true}})
    if(!i?.conteudoCifrado) return false
    const c=JSON.parse(decryptSecret(i.conteudoCifrado)) as ConteudoEntrada
    return jidRecebidoVerificado(c.remoteJid,c.remoteJidAlt)?.telefone===telefone
  }
  if(s.destinatarioTipo==="cliente") return !!await destinoCliente(tx,s.organizacaoId,s.destinatarioId,telefone)
  if(s.destinatarioTipo==="envio_manual") return !!await destinoEnvioManual(tx,s.organizacaoId,s.destinatarioId,telefone)
  const d=await destinoAutorizado(tx,s.organizacaoId,telefone)
  return d?.tipo===s.destinatarioTipo && d.id===s.destinatarioId
}
const niveis:Record<string,number>={aceito:1,entregue:2,lido:3}
export async function reconciliarRecibos(tx:Tx,s:SaidaWhatsapp) {
  if(!s.instanceId || !s.providerMessageId) return
  const recibos=await tx.reciboWhatsapp.findMany({where:{organizacaoId:s.organizacaoId,instanceId:s.instanceId,providerMessageId:s.providerMessageId,telefoneHash:s.telefoneHash}})
  const melhor=recibos.sort((a,b)=>(niveis[b.estado]??0)-(niveis[a.estado]??0))[0]
  if(melhor && (niveis[melhor.estado]??0)>(niveis[s.estado]??0))
    await tx.saidaWhatsapp.update({where:{id:s.id,organizacaoId:s.organizacaoId},data:{estado:melhor.estado,motivo:null,proximaTentativa:null}})
}
/** Chamado somente após autenticar o envelope e revalidar a configuração. */
export async function registrarRecibos(tx:Tx,organizacaoId:string,instanceId:string,data:unknown,dataEvento:unknown) {
  const eventos=Array.isArray(data) ? data : [data]
  if(eventos.length>50) throw new Error("Lote de recibos inválido")
  const ocorridoEm=typeof dataEvento==="string" ? new Date(dataEvento) : new Date()
  if(!Number.isFinite(ocorridoEm.getTime()) || ocorridoEm.getTime()>Date.now()+300_000) throw new Error("Data inválida")
  let registrados=0
  for(const valor of eventos) {
    const e=objeto(valor)
    const mapa:Record<string,string>={SERVER_ACK:"aceito",DELIVERY_ACK:"entregue",READ:"lido",PLAYED:"lido"}
    const estado=typeof e.status==="string" ? mapa[e.status] : undefined
    if(e.fromMe!==true || !estado || typeof e.keyId!=="string" || !e.keyId || e.keyId.length>128) continue
    const telefone=jidRecebidoVerificado(e.remoteJid,e.remoteJidAlt)?.telefone
    // A Evolution v2 manda o recibo com o LID do contato, não com o telefone. Aí a
    // prova é o ID que o próprio provedor devolveu ao nosso envio nesta instância.
    const telefoneHash=telefone ? hashTelefone(telefone) : typeof e.remoteJid==="string" && /^\d+@lid$/.test(e.remoteJid) ?
      (await tx.saidaWhatsapp.findFirst({where:{organizacaoId,instanceId,providerMessageId:e.keyId},select:{telefoneHash:true}}))?.telefoneHash : undefined
    if(!telefoneHash) continue
    const chave=createHash("sha256").update(JSON.stringify([instanceId,e.keyId,estado,ocorridoEm.toISOString(),telefoneHash])).digest("hex")
    const r=await tx.reciboWhatsapp.createMany({data:{organizacaoId,instanceId,providerMessageId:e.keyId,telefoneHash,chave,estado,ocorridoEm},skipDuplicates:true})
    registrados+=r.count
    // Mesmo lock de organização usado pelo worker evita perder recibo anterior à resposta HTTP.
    const s=await tx.saidaWhatsapp.findFirst({where:{organizacaoId,instanceId,providerMessageId:e.keyId,telefoneHash}})
    if(s) await reconciliarRecibos(tx,s)
  }
  return registrados
}
type RespostaEnvio={estado:"aceito"|"falhou"|"aguardando"|"desconhecido";motivo:string|null;httpStatus?:number;providerMessageId?:string;esperaMs?:number}
type ConfigEnvio={instanceUrl:string;instanceId:string;apiKey:string}
export type ImagemEnvio={base64:string;mimetype:string;nomeArquivo:string}
export async function enviarEvolution(config:ConfigEnvio,telefone:string,texto:string,imagem?:ImagemEnvio):Promise<RespostaEnvio> {
  // Com imagem: uma mensagem só, a arte com o texto de legenda (sendMedia da Evolution 2.3.7).
  const rota=imagem ? "sendMedia" : "sendText"
  const corpo=imagem ? {number:telefone,mediatype:"image",mimetype:imagem.mimetype,caption:texto,media:imagem.base64,fileName:imagem.nomeArquivo}
    : {number:telefone,text:texto}
  try {
    const r=await fetch(`${config.instanceUrl.replace(/\/$/,"")}/message/${rota}/${encodeURIComponent(config.instanceId)}`,{
      method:"POST",headers:{"Content-Type":"application/json",apikey:config.apiKey},
      body:JSON.stringify(corpo),signal:AbortSignal.timeout(imagem ? 25_000 : 15_000),redirect:"error",
    })
    const body=objeto(await r.json().catch(()=>null)),key=objeto(body.key)
    const providerMessageId=typeof key.id==="string" && key.id.length>0 && key.id.length<=128 ? key.id : undefined
    if(r.ok && providerMessageId) return {estado:"aceito",motivo:null,httpStatus:r.status,providerMessageId}
    if(r.ok || providerMessageId) return {estado:"desconhecido",motivo:"resposta_inconclusiva",httpStatus:r.status,providerMessageId}
    if(r.status===429 || r.status>=500) {
      const retry=r.headers.get("retry-after")
      const segundos=retry && /^\d+$/.test(retry) ? Number(retry)*1000 : retry ? new Date(retry).getTime()-Date.now() : 0
      return {estado:"aguardando",motivo:r.status===429 ? "limite_provedor" : "erro_provedor",httpStatus:r.status,
        esperaMs:Number.isFinite(segundos) ? Math.max(0,Math.min(segundos,86400_000)) : 0}
    }
    return {estado:"falhou",motivo:"rejeitado_provedor",httpStatus:r.status}
  } catch { return {estado:"desconhecido",motivo:"timeout_ou_rede"} }
}

/**
 * Manda o aviso com a arte da turma do NuFlow (lib/avisos-arte.ts) quando ela
 * está ligada e o aviso tem uma; senão, só o texto, como sempre foi.
 *
 * A arte nunca pode custar o aviso nem duplicá-lo:
 * - só na primeira tentativa; uma nova tentativa já vai só com o texto;
 * - se desenhar a arte falhar, vai só o texto, sem ter tocado a rede;
 * - se a Evolution RECUSAR a imagem (resposta HTTP de erro, fora o 429), manda o
 *   texto na mesma hora — recusa clara quer dizer que nada foi entregue;
 * - se a resposta for incerta (tempo esgotado, rede), NÃO manda o texto: a
 *   imagem pode ter chegado, e aí sairiam duas mensagens. Fica "desconhecido",
 *   como qualquer envio incerto.
 */
async function enviarComArte(cfg:ConfigEnvio,s:SaidaWhatsapp,telefone:string,texto:string):Promise<RespostaEnvio> {
  // Relatório de sexta (resumo-semana-envio.ts): a imagem É o relatório, então
  // vai sem depender das artes ligadas e também numa nova tentativa. As outras
  // garantias (falhou o desenho ou a Evolution recusou: só o texto) valem igual.
  const resumo=lerChaveDoResumo(s.chave)
  const familia=!resumo && artesLigadas(telefone,s.destinatarioTipo==="cliente" ? "cliente" : "equipe") && s.tentativas===0 ? familiaDaSaida(s) : null
  if(!resumo && !familia) return enviarEvolution(cfg,telefone,texto)
  let imagem:ImagemEnvio
  try {
    if(resumo) {
      const [{fichaDaSaida},{imagemDoResumo}]=await Promise.all([import("@/lib/resumo-semana-envio"),import("@/lib/resumo-semana-imagem")])
      imagem=await imagemDoResumo(await fichaDaSaida(s.organizacaoId,resumo.area,resumo.de))
    } else {
      const {imagemDoAviso}=await import("@/lib/avisos-arte-imagem")
      imagem=await imagemDoAviso(familia!,s.id)
    }
  } catch (e) {
    console.error("[WhatsApp] Arte do aviso não desenhada, vai só o texto:",e instanceof Error ? e.message : e)
    return enviarEvolution(cfg,telefone,texto)
  }
  const comArte=await enviarEvolution(cfg,telefone,texto,imagem)
  const recusada=comArte.httpStatus!==undefined && comArte.httpStatus!==429 && (comArte.estado==="falhou" || comArte.estado==="aguardando")
  if(!recusada) return comArte
  console.error(`[WhatsApp] Evolution recusou a arte (HTTP ${comArte.httpStatus}), vai só o texto`)
  return enviarEvolution(cfg,telefone,texto)
}

export async function processarSaidas(organizacaoId:string) {
  // Reconciliar estados sem envio também para empresa pausada/validade vencida.
  await comOrg(organizacaoId,()=>prisma.saidaWhatsapp.updateMany({where:{organizacaoId,estado:"aguardando",expiraEm:{lte:new Date()}},
    data:{estado:"expirado",motivo:"validade_expirada",proximaTentativa:null}}))
  await comOrg(organizacaoId,async()=>{
    const org=await prisma.organizacao.findUnique({where:{id:organizacaoId},select:{ativo:true}})
    if(!org?.ativo) await prisma.saidaWhatsapp.updateMany({where:{organizacaoId,estado:"aguardando"},data:{estado:"cancelado",motivo:"empresa_inativa",proximaTentativa:null}})
    // Retenção da cópia de saída: sete dias, conservando chave/tentativas/recibos.
    // Só as linhas que ainda guardam conteúdo: regravar as já limpas a cada rodada
    // movia o updatedAt de todas, e a saúde lia falha antiga como falha da última hora.
    await prisma.saidaWhatsapp.updateMany({where:{organizacaoId,conteudoExpiraEm:{lte:new Date()},
      OR:[{telefoneCifrado:{not:null}},{conteudoCifrado:{not:null}}]},data:{telefoneCifrado:null,conteudoCifrado:null}})
  })
  const fila=criarFila(prisma),inicio=Date.now()
  const resumo={reivindicados:0,aceitos:0,falhos:0,desconhecidos:0,semEnvio:0}
  // Drena em série, um envio por vez e com intervalo, até o lote ou o tempo acabar.
  // Um por chamada deixava a fila 15 min atrás e a demanda editada nesse meio
  // tempo cancelava o aviso (objeto_alterado).
  for(let n=0;n<LOTE_ENVIOS && Date.now()-inicio<ORCAMENTO_MS;n++) {
    const [job]=await fila.reivindicar(organizacaoId,1,[TIPO])
    if(!job) break
    resumo.reivindicados++
    if(n>0) await new Promise(r=>setTimeout(r,INTERVALO_ENVIOS_MS))
    const lease={id:job.id,organizacaoId,leaseToken:job.leaseToken!}
    let envioIniciado=false
    try {
      const preparado=await fila.comLease(lease,async(tx,j)=>{
        const s=await tx.saidaWhatsapp.findFirst({where:{id:j.referencia,organizacaoId}})
        if(!s || s.pausada || s.estado!=="aguardando" || objeto(j.payload).revisao!==s.revisao) return null
        const falhar=async(estado:string,motivo:string)=>{await tx.saidaWhatsapp.update({where:{id:s.id,organizacaoId},data:{estado,motivo,proximaTentativa:null}});return null}
        if(j.versao!==1) return falhar("falhou","versao_nao_suportada")
        if(s.expiraEm.getTime()<=Date.now()+20_000) return falhar("expirado","validade_expirada")
        if(s.tentativas>=5) return falhar("falhou","tentativas_esgotadas")
        if(process.env.WHATSAPP_EVOLUTION_CONTRATO!=="2.3.7") return falhar("falhou","contrato_nao_validado")
        const cfg=await tx.configWhatsapp.findFirst({where:{organizacaoId,ativo:true}})
        if(!cfg) return falhar("falhou","sem_config")
        if(!s.telefoneCifrado || !s.conteudoCifrado) return falhar("expirado","conteudo_expirado")
        if(s.origem==="legado" && s.referencia!=="aviso") {
          const d=await tx.demanda.findFirst({where:{id:s.referencia,organizacaoId},select:{updatedAt:true}})
          if(!d || d.updatedAt>s.createdAt) return falhar("cancelado","objeto_alterado")
        }
        if(s.origem==="regra" && (!s.regraContexto || !await contextoRegraValido(tx,organizacaoId,s.regraContexto as ContextoRegra,new Date()))) return falhar("cancelado","regra_resolvida")
        const telefone=decryptSecret(s.telefoneCifrado),texto=decryptSecret(s.conteudoCifrado)
        if(!await destinoContinuaValido(tx,s,telefone,cfg.instanceId)) return falhar("cancelado","destinatario_alterado")
        // Cobrança a quem pediu: o modo COBRANCA_SOLICITANTE=teste:<tel> vale também
        // para o que já estava na fila; e a mandada à mão para quando o card sai da etapa.
        if(s.origem==="regra" && (s.regraContexto as ContextoRegra|null)?.tipo==="solicitante" && !ambientePermite(telefone)) return falhar("cancelado","regra_resolvida")
        if(s.destinatarioTipo==="envio_manual" && !await envioManualAindaVale(tx,organizacaoId,s.destinatarioId)) return falhar("cancelado","regra_resolvida")
        const tentativa=await tx.tentativaWhatsapp.create({data:{organizacaoId,saidaId:s.id,numero:s.tentativas+1,leaseToken:lease.leaseToken,resultado:"iniciada"}})
        // Persistir incerteza ANTES da rede. Crash aqui jamais autoriza reenvio cego.
        await tx.saidaWhatsapp.update({where:{id:s.id,organizacaoId},data:{estado:"desconhecido",motivo:"envio_iniciado",
          instanceId:cfg.instanceId,tentativas:{increment:1},proximaTentativa:null}})
        return {s,cfg,telefone,texto,tentativa}
      })
      if(!preparado) {
        await fila.concluirLocal(lease,async()=>{})
        const atual=await comOrg(organizacaoId,()=>prisma.saidaWhatsapp.findFirst({where:{id:job.referencia,organizacaoId},select:{estado:true}}))
        if(atual?.estado==="falhou") resumo.falhos++
        else if(atual?.estado==="desconhecido") resumo.desconhecidos++
        else resumo.semEnvio++
        continue
      }
      envioIniciado=true
      // Rede fora da transação. Nunca alternar número como reação a HTTP/timeout.
      const resposta=await enviarComArte(preparado.cfg,preparado.s,preparado.telefone,preparado.texto)
      const salvo=await fila.concluirLocal(lease,async tx=>{
        const atual=await tx.saidaWhatsapp.findFirstOrThrow({where:{id:preparado.s.id,organizacaoId}})
        const proxima=new Date(Date.now()+Math.max(resposta.esperaMs??0,30_000*2**(atual.tentativas-1)))
        let estado=resposta.estado,motivo=resposta.motivo
        if(estado==="aguardando" && (atual.tentativas>=5 || proxima>=atual.expiraEm)) {estado="falhou";motivo="tentativas_esgotadas"}
        await tx.tentativaWhatsapp.update({where:{id:preparado.tentativa.id,organizacaoId,leaseToken:lease.leaseToken},data:{
          resultado:estado,motivo,httpStatus:resposta.httpStatus,providerMessageId:resposta.providerMessageId,finishedAt:new Date()}})
        const s=await tx.saidaWhatsapp.update({where:{id:atual.id,organizacaoId},data:{estado,motivo,
          providerMessageId:resposta.providerMessageId,proximaTentativa:estado==="aguardando" ? proxima : null}})
        if(resposta.providerMessageId) await reconciliarRecibos(tx,s)
        if(estado==="aguardando") await agendar(tx,s,proxima)
      })
      if(salvo && resposta.estado==="aceito") resumo.aceitos++
      else if(resposta.estado==="desconhecido" || !salvo) resumo.desconhecidos++
      else resumo.falhos++
    } catch {
      // Se já houve preparação, permanece desconhecido. A retomada não fará nova rede.
      await fila.falhar(lease).catch(()=>false)
      if(envioIniciado) resumo.desconhecidos++; else resumo.falhos++
    }
  }
  return resumo
}

export const MOTIVOS_REENVIO=["config_corrigida","provedor_normalizado","destinatario_revalidado"] as const
export async function tentarNovamente(organizacaoId:string,id:string,usuarioId:string,motivo:string) {
  if(!MOTIVOS_REENVIO.includes(motivo as typeof MOTIVOS_REENVIO[number])) throw new Error("Informe o motivo da nova tentativa")
  return comOrg(organizacaoId,()=>prisma.$transaction(async tx=>{
    const [org]=await tx.$queryRaw<{ativo:boolean}[]>`SELECT ativo FROM organizacoes WHERE id=${organizacaoId} FOR UPDATE`
    const s=await tx.saidaWhatsapp.findFirst({where:{id,organizacaoId}})
    if(!org?.ativo || !s) throw new Error("Saída indisponível")
    if(s.estado==="aguardando") return s
    // Desconhecido/aceito/entregue/lido jamais ganham retry por botão.
    if(s.estado!=="falhou" || s.tentativas>=5 || s.expiraEm.getTime()<=Date.now()+20_000) throw new Error("Esta saída não permite nova tentativa")
    const cfg=await tx.configWhatsapp.findFirst({where:{organizacaoId,ativo:true},select:{instanceId:true}})
    if(!cfg || !s.telefoneCifrado || !s.conteudoCifrado || !await destinoContinuaValido(tx,s,decryptSecret(s.telefoneCifrado),cfg.instanceId)) throw new Error("Revalide conexão e destinatário")
    const nova=await tx.saidaWhatsapp.update({where:{id,organizacaoId},data:{estado:"aguardando",motivo:null,revisao:{increment:1},proximaTentativa:new Date()}})
    await agendar(tx,nova)
    const {registrarAuditoria,correlacaoAuditoria}=await import("@/lib/auditoria")
    await registrarAuditoria(tx,{organizacaoId,usuarioId},{acao:"whatsapp.retentativa",recurso:"saida_whatsapp",recursoId:id,correlationId:correlacaoAuditoria(),resultado:"intencao",depois:{motivo}})
    return nova
  }))
}

/**
 * Tira da fila o que ainda não saiu (aguardando ou falhou, que pode ser
 * reenviado à mão) e que deixou de valer — o convite trocado ou reenviado
 * (11/11/2026): sem isso, a mensagem antiga ainda entregava um link morto.
 * A revisão sobe, então um job já agendado acha a saída mudada e não envia; o
 * que já começou a ir para a rede ("desconhecido") não se desfaz.
 */
export async function cancelarSaidasPendentes(tx:Tx,organizacaoId:string,filtro:{chaves?:string[];prefixo?:string},motivo:string) {
  const ondeChave=[...(filtro.chaves?.length ? [{chave:{in:filtro.chaves}}] : []),...(filtro.prefixo ? [{chave:{startsWith:filtro.prefixo}}] : [])]
  if(!ondeChave.length) return 0
  const r=await tx.saidaWhatsapp.updateMany({where:{organizacaoId,estado:{in:["aguardando","falhou"]},OR:ondeChave},
    data:{estado:"cancelado",pausada:false,motivo,proximaTentativa:null,revisao:{increment:1}}})
  return r.count
}
/** Serializado com a preparação do worker; nenhuma ação depois do início da rede. */
export async function controlarSaida(organizacaoId:string,id:string,usuarioId:string,acao:"pausar"|"retomar"|"cancelar") {
  return comOrg(organizacaoId,()=>prisma.$transaction(async tx=>{
    const [org]=await tx.$queryRaw<{ativo:boolean}[]>`SELECT ativo FROM organizacoes WHERE id=${organizacaoId} FOR UPDATE`
    const s=await tx.saidaWhatsapp.findFirst({where:{id,organizacaoId}})
    if(!org?.ativo || !s || !["aguardando","falhou"].includes(s.estado)) throw new Error("Ação indisponível")
    if(acao!=="cancelar" && (s.estado!=="aguardando" || s.expiraEm.getTime()<=Date.now()+20_000)) throw new Error("Ação indisponível")
    if((acao==="pausar" && s.pausada) || (acao==="retomar" && !s.pausada)) return s
    const nova=await tx.saidaWhatsapp.update({where:{id,organizacaoId},data:acao==="cancelar"?
      {estado:"cancelado",pausada:false,motivo:"cancelado_operador",proximaTentativa:null}:
      {pausada:acao==="pausar",revisao:{increment:1}}})
    if(acao==="retomar") await agendar(tx,nova,nova.proximaTentativa && nova.proximaTentativa>new Date()?nova.proximaTentativa:new Date())
    const {registrarAuditoria,correlacaoAuditoria}=await import("@/lib/auditoria")
    await registrarAuditoria(tx,{organizacaoId,usuarioId},{acao:`whatsapp.${acao}`,recurso:"saida_whatsapp",recursoId:id,correlationId:correlacaoAuditoria()})
    return nova
  }))
}
