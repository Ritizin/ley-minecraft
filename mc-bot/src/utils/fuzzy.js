// Utilitários de correspondência aproximada de texto, usados pra entender
// mensagens de chat "tortas" (erro de digitação, sem acento, gíria) sem
// precisar de uma API de linguagem externa.

// Remove acentos, pontuação e normaliza espaços/caixa.
function normalize(str) {
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // tira acentos (á -> a, ç -> c vira "c" mesmo, ok)
    .replace(/[^a-z0-9\s]/g, ' ') // tira pontuação/emoji
    .replace(/\s+/g, ' ')
    .trim();
}

// Distância de edição clássica (Levenshtein) entre duas strings.
function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1, // remoção
        curr[j - 1] + 1, // inserção
        prev[j - 1] + cost // substituição
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

// Tolerância proporcional ao tamanho da palavra-chave. Precisa ser
// conservadora: o português tem muitos pares de palavras reais e comuns que
// diferem por 1 letra só (ex: "caçar" x "cavar", "para" x "pra"/"pega"), e
// tolerância demais nessas faz o reconhecimento "roubar" comandos de frases
// inocentes. Por isso só libera folga de verdade em palavras mais longas
// (onde um erro de digitação de fato costuma acontecer e a chance de colidir
// com outra palavra real do idioma é bem menor).
function maxDistFor(keyword) {
  if (keyword.length <= 5) return 0; // palavras curtas: só bate exato
  if (keyword.length <= 8) return 1;
  if (keyword.length <= 11) return 2;
  return 3;
}

function fuzzyEquals(word, keyword) {
  if (!word) return false;
  if (word === keyword) return true;
  if (Math.abs(word.length - keyword.length) > maxDistFor(keyword) + 1) return false;
  return levenshtein(word, keyword) <= maxDistFor(keyword);
}

// Verifica se algum token da mensagem "bate" com alguma palavra-chave da lista.
function anyMatch(tokens, keywords) {
  return tokens.some((t) => keywords.some((k) => fuzzyEquals(t, k)));
}

// Conta quantas palavras-chave distintas apareceram (usado pra pontuar intenção
// mais específica quando duas intenções concorrem pela mesma mensagem).
function matchScore(tokens, keywords) {
  let score = 0;
  for (const k of keywords) {
    if (tokens.some((t) => fuzzyEquals(t, k))) score++;
  }
  return score;
}

module.exports = { normalize, levenshtein, fuzzyEquals, anyMatch, matchScore };
