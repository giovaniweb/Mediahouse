#!/usr/bin/env node
// Publica o Acervo de vídeos (tela /acervo) de uma empresa.
//
// Entrada: a pasta que `_CEREBRO/ferramentas/pagina_download_nuflow.py` gera no
// Mac (hoje ~/Movies/NuFlow_pagina), com `acervo.json` e `miniaturas/`.
//
// Saída: `indice.json` compacto (lista em linhas, sem o caminho no Drive) e as
// miniaturas no bucket privado `midia` do Supabase, em
// `org/<organizacaoId>/acervo/`. Não precisa de deploy: a tela lê a lista nova
// na próxima vez que abrir.
//
// Uso:
//   node scripts/acervo/publicar-acervo.mjs --pasta ~/Movies/NuFlow_pagina --saida <pasta>
//       Só gera, numa pasta local (para testar com ACERVO_PASTA_LOCAL=<pasta>).
//   node scripts/acervo/publicar-acervo.mjs --pasta ~/Movies/NuFlow_pagina --org <organizacaoId>
//       Mostra o que subiria. Nada é enviado.
//   ... --org <organizacaoId> --aplicar
//       Sobe. Precisa de NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY
//       no ambiente. Miniatura já enviada não sobe de novo (o nome é o hash do
//       conteúdo). A lista só é trocada se todas as miniaturas subiram; se
//       alguma falhar, sai com código 2 e lista as que faltaram.
import { readFile, readdir, writeFile, mkdir, symlink, rm } from "node:fs/promises"
import path from "node:path"
import os from "node:os"

const args = process.argv.slice(2)
const valor = (nome) => { const i = args.indexOf(nome); return i >= 0 ? args[i + 1] : undefined }
const casa = (p) => p?.replace(/^~(?=\/|$)/, os.homedir())
const pasta = casa(valor("--pasta"))
const saida = casa(valor("--saida"))
const org = valor("--org")
const aplicar = args.includes("--aplicar")
if (!pasta || (!saida && !org)) {
  console.error("Uso: --pasta <pasta do gerador> e (--saida <pasta local> | --org <organizacaoId> [--aplicar])")
  process.exit(1)
}
if (org && !/^[a-z0-9]{20,40}$/.test(org)) { console.error("--org precisa ser o id da empresa (cuid)."); process.exit(1) }

const MINIATURA = /^[a-f0-9]{6,64}\.jpg$/
const brutos = JSON.parse(await readFile(path.join(pasta, "acervo.json"), "utf8"))
const nasPastas = new Set((await readdir(path.join(pasta, "miniaturas"))).filter((a) => MINIATURA.test(a)))

const colunas = ["nome", "ano", "formato", "equipamento", "duracao", "driveId", "miniatura", "bytes", "legenda", "falas", "imagemDescricao", "imagemBusca", "titulo", "sinopse", "palavras"]
let semLink = 0, semMiniatura = 0, comImagem = 0, comTitulo = 0
const itens = brutos.map((v) => {
  if (!v.drive_id) semLink++
  const mini = MINIATURA.test(v.miniatura ?? "") && nasPastas.has(v.miniatura) ? v.miniatura : ""
  if (!mini) semMiniatura++
  if (v.imagem_busca) comImagem++
  if (v.titulo) comTitulo++
  return [
    String(v.nome ?? ""), String(v.ano ?? ""), String(v.formato ?? ""), String(v.equipamento ?? ""),
    Math.round(Number(v.duracao_s) * 10) / 10 || 0, String(v.drive_id ?? ""), mini, Number(v.bytes) || 0,
    String(v.legenda_instagram ?? ""),
    (Array.isArray(v.transcricao) ? v.transcricao : []).map(([s, t]) => [Math.round(Number(s) * 10) / 10 || 0, String(t)]),
    String(v.imagem_descricao ?? ""), String(v.imagem_busca ?? ""),
    String(v.titulo ?? "").trim(), String(v.sinopse ?? "").trim(),
    (Array.isArray(v.palavras) ? v.palavras.join(" ") : String(v.palavras ?? "")).trim(),
  ]
})
const indice = JSON.stringify({ versao: 1, geradoEm: new Date().toISOString(), colunas, itens })
const usadas = [...new Set(itens.map((l) => l[6]).filter(Boolean))]
console.log(`${itens.length} vídeos · ${semLink} sem link do Drive · ${semMiniatura} sem miniatura · ${comImagem} com descrição da imagem · ${comTitulo} com título · lista de ${(indice.length / 1e6).toFixed(1)} MB · ${usadas.length} miniaturas`)

if (saida) {
  await mkdir(saida, { recursive: true })
  await writeFile(path.join(saida, "indice.json"), indice)
  await rm(path.join(saida, "miniaturas"), { force: true, recursive: false }).catch(() => {})
  await symlink(path.join(pasta, "miniaturas"), path.join(saida, "miniaturas")).catch(() => {})
  console.log(`Gerado em ${saida}. Para testar: ACERVO_PASTA_LOCAL=${saida}`)
}

if (org) {
  const base = `org/${org}/acervo`
  if (!aplicar) {
    console.log(`Simulação: subiria ${base}/indice.json e as miniaturas que faltarem em ${base}/miniaturas/. Rode com --aplicar para enviar.`)
    process.exit(0)
  }
  const { createClient } = await import("@supabase/supabase-js")
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) { console.error("Faltam NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente."); process.exit(1) }
  const bucket = createClient(url, key).storage.from("midia")

  const existentes = new Set()
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await bucket.list(`${base}/miniaturas`, { limit: 1000, offset })
    if (error) throw new Error(`Listar miniaturas: ${error.message}`)
    data.forEach((o) => existentes.add(o.name))
    if (data.length < 1000) break
  }
  const faltam = usadas.filter((a) => !existentes.has(a))
  console.log(`${existentes.size} miniaturas já no storage; ${faltam.length} para enviar.`)
  let enviadas = 0
  const falharam = []
  const fila = [...faltam]
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let a = fila.shift(); a; a = fila.shift()) {
      const { error } = await bucket.upload(`${base}/miniaturas/${a}`, await readFile(path.join(pasta, "miniaturas", a)), { contentType: "image/jpeg", cacheControl: "31536000", upsert: false })
      if (error && !/exists/i.test(error.message)) falharam.push(`${a}: ${error.message}`)
      else if (++enviadas % 250 === 0) console.log(`  ${enviadas}/${faltam.length}`)
    }
  }))
  // Miniatura que não subiu: a lista publicada fica como estava. Publicar a
  // nova apontaria para arquivos que não estão no bucket. Rodar de novo envia
  // só as que faltam.
  if (falharam.length) {
    console.error(`${falharam.length} miniaturas não subiram; a lista publicada NÃO foi trocada:`)
    falharam.forEach((f) => console.error(`  ${f}`))
    process.exit(2)
  }
  // A lista por último: a tela nunca aponta para miniatura que ainda não subiu.
  const { error } = await bucket.upload(`${base}/indice.json`, Buffer.from(indice), { contentType: "application/json", cacheControl: "60", upsert: true })
  if (error) throw new Error(`Enviar a lista: ${error.message}`)
  console.log(`Pronto: ${enviadas} miniaturas enviadas; lista substituída em ${base}/indice.json.`)
}
