// Sinônimos da busca do Acervo de vídeos (tela /acervo).
//
// Quem busca "braço" quer também o vídeo em que a médica diz "tchauzinho" ou
// "membros superiores". Cada chave é a palavra como a pessoa digita
// (normalizada: minúscula, sem acento); a lista é o que conta como a mesma
// coisa na fala, no nome ou na legenda. Pedaços valem como começo de palavra
// ("flacid" acha "flacidez", "flácido"); até 4 letras, só a palavra inteira.
//
// PARA AUMENTAR: acrescente uma linha. A chave entra sozinha na lista dela
// (não precisa repetir), e a busca acha a chave também pelo radical ("braços"
// cai em "braco").
export const SINONIMOS: Record<string, string[]> = {
  braco: ["tchauzinho", "membros superiores"],
  barriga: ["abdomen", "abdome", "abdominal"],
  coxa: ["culote"],
  papada: ["submento"],
  rosto: ["face", "facial"],
  gluteo: ["bumbum"],
  flacidez: ["flacid"],
  gordura: ["gordurinha", "adipos"],
  aplicacao: ["aplic", "procedimento"],
  celulite: ["celulit"],
  ruga: ["rugas", "rugosidade"],
  estria: [],
  cabelo: ["capilar", "calvicie"],
  olheira: ["palpebra"],
}
