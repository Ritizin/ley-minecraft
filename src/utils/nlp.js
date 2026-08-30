// Interpretação de linguagem natural pro chat do jogo.
//
// Isso NÃO é um NLU genérico nem usa nenhuma IA externa — é um casador de
// palavras-chave com tolerância a erro de digitação (fuzzy match via
// Levenshtein, ver ./fuzzy.js). A ideia é cobrir frases do tipo:
//   "ley fas uma caza ai vamo minerar"   -> casa-grande
//   "mim da maderia"                     -> coletar madeira
//   "leis faz um bau"                    -> (sem baú pra "fazer", vira !guardar)
//   "vamo cacar uns bicho"               -> cacar
// mesmo com erro de digitação, gíria e sem pontuação/acento.
//
// Devolve { cmd, args } no MESMO formato que os comandos "!" usam (cmd = nome
// do comando já existente em commands.js, args = array de strings), ou `null`
// se não reconheceu nada com confiança suficiente. Isso deixa o dispatcher de
// commands.js igual pros dois casos.

const { normalize, anyMatch, matchScore } = require('./fuzzy');

// --- palavras-chave por categoria -----------------------------------------

// "fas" e "constroe" ficam explícitos aqui (em vez de depender de fuzzy match)
// porque são erros de digitação comuns demais em palavras curtas, onde a
// tolerância a erro fica desligada de propósito (ver utils/fuzzy.js) — curto
// demais pra arriscar confundir com outra palavra do idioma.
const VERBOS_CONSTRUIR = ['faz', 'fas', 'faca', 'fazer', 'constroi', 'constroe', 'construir', 'monta', 'montar', 'cria', 'criar', 'levanta'];
const VERBOS_IR = ['vai', 'ir', 'volta', 'voltar', 'retorna'];
const VERBOS_MARCAR = ['marca', 'marcar', 'salva', 'salvar'];
const VERBOS_TRAZER = [
  'traz', 'trazer', 'pega', 'pegar', 'consegue', 'conseguir', 'arruma', 'arrumar',
  'junta', 'juntar', 'coleta', 'coletar', 'corta', 'cortar', 'da', 'quero',
  'precisa', 'precisando', 'preciso', 'falta', 'faltando', 'cade',
];

const PALAVRAS_CASA = ['casa', 'caza', 'kasa', 'base', 'construcao', 'cabana'];
const PALAVRAS_CASA_GRANDE = ['grande', 'grandona', 'enorme', 'maior', 'mansao'];
const PALAVRAS_CASA_BASE = ['secreta', 'escondida', 'esconderijo', 'discreta', 'pequena', 'pequeninha'];

const MATERIAIS = [
  { keywords: ['madeira', 'madeiras', 'maderia', 'madera', 'lenha', 'tora', 'toras', 'arvore', 'arvores'], item: 'wood_logs', unit: 'log' },
  { keywords: ['tabua', 'tabuas', 'prancha', 'pranchas', 'planks', 'plank'], item: 'oak_planks', unit: 'plank' },
  { keywords: ['pedra', 'pedras', 'pedregulho', 'cobblestone', 'cascalho'], item: 'cobblestone', unit: 'block' },
  { keywords: ['carvao'], item: 'coal', unit: 'block' },
  { keywords: ['tocha', 'tochas', 'archote', 'archotes'], item: 'torch', unit: 'torch' },
];

const NUMEROS_POR_EXTENSO = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5,
  seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, uns: 2, umas: 2,
};

function tokensOf(message) {
  return normalize(message).split(' ').filter(Boolean);
}

// Extrai quantidade mencionada perto de uma palavra de material: número
// literal ("64"), número por extenso ("dois") multiplicado por "stack"/"pilha"
// (64 cada), ou só a palavra "stack"/"pilha" sozinha (= 1 stack).
function extractQuantity(tokens, defaultQty) {
  let stacks = 0;
  let literal = null;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/^\d+$/.test(t)) {
      literal = parseInt(t, 10);
      continue;
    }
    if (t === 'stack' || t === 'stacks' || t === 'pilha' || t === 'pilhas') {
      // pega o número antes, se tiver ("2 stacks"), senão assume 1 ("um stack"/"stack")
      const prev = tokens[i - 1];
      const n = literal ?? NUMEROS_POR_EXTENSO[prev] ?? 1;
      stacks += n;
      literal = null;
    }
  }

  if (stacks > 0) return stacks * 64;
  if (literal) return literal;
  return defaultQty;
}

function matchMaterial(tokens) {
  for (const mat of MATERIAIS) {
    if (anyMatch(tokens, mat.keywords)) return mat;
  }
  return null;
}

// --- intenção principal ------------------------------------------------

function parseIntent(rawMessage) {
  const tokens = tokensOf(rawMessage);
  if (!tokens.length) return null;

  // 1. parar / cancelar — sempre prioridade máxima, igual ao !parar
  if (anyMatch(tokens, ['para', 'parar', 'pare', 'stop', 'cancela', 'cancelar', 'chega'])) {
    return { cmd: 'parar', args: [] };
  }

  // 2. ajuda
  if (anyMatch(tokens, ['ajuda', 'help', 'comandos', 'comando'])) {
    return { cmd: 'ajuda', args: [] };
  }

  // 3. diamante tem prioridade sobre "minerar" genérico
  if (anyMatch(tokens, ['diamante', 'diamantes'])) {
    return { cmd: 'minerar-diamante', args: [] };
  }

  // 4. construir casa — precisa de verbo de construção + palavra "casa"
  //    (isso evita confundir com "!vai pra casa"/"!marca casa", que usam
  //    "casa" mas SEM verbo de construção). Checado ANTES do "minerar"
  //    genérico porque exigir duas palavras-chave ao mesmo tempo é uma
  //    intenção mais específica — se a frase tiver as duas ("faz uma casa...
  //    minerar"), a construção é o pedido principal.
  if (anyMatch(tokens, PALAVRAS_CASA) && anyMatch(tokens, VERBOS_CONSTRUIR)) {
    const wantsSecret = matchScore(tokens, PALAVRAS_CASA_BASE) > 0;
    const wantsBig = matchScore(tokens, PALAVRAS_CASA_GRANDE) > 0;
    return { cmd: wantsSecret && !wantsBig ? 'casa-base' : 'casa-grande', args: [] };
  }

  // 5. marcar casa/base atual (sem verbo de construção, com verbo de marcar)
  if (anyMatch(tokens, PALAVRAS_CASA) && anyMatch(tokens, VERBOS_MARCAR)) {
    return { cmd: 'marcar-casa', args: [] };
  }

  // 6. ir/voltar pra casa
  if (anyMatch(tokens, PALAVRAS_CASA) && anyMatch(tokens, VERBOS_IR)) {
    return { cmd: 'ir-para-casa', args: [] };
  }

  // 7. minerar / minério genérico (só chega aqui se não bateu com nada da
  //    casa acima, ou se não tinha palavra de casa na frase)
  if (anyMatch(tokens, ['minerar', 'minera', 'mine', 'mineracao', 'minerio', 'minerios'])) {
    return { cmd: 'minerar', args: [] };
  }

  // 8. baú / guardar itens
  if (anyMatch(tokens, ['bau', 'baus', 'deposita', 'depositar', 'guarda', 'guardar', 'organiza'])) {
    // "guarda"/"guardar" sozinho é ambíguo com "modo guarda" (defesa) — só
    // decide aqui se tiver menção a baú/itens/inventário, ou verbo "depositar"
    if (anyMatch(tokens, ['bau', 'baus', 'deposita', 'depositar', 'organiza', 'item', 'itens', 'inventario'])) {
      return { cmd: 'guardar', args: [] };
    }
  }

  // 9. coletar material específico (traz/pega/corta madeira, pedra, etc.)
  const material = matchMaterial(tokens);
  if (material && anyMatch(tokens, VERBOS_TRAZER)) {
    const defaultQty = material.unit === 'log' || material.unit === 'block' ? 64 : material.unit === 'torch' ? 8 : 32;
    const qty = extractQuantity(tokens, defaultQty);
    return { cmd: 'coletar', args: [material.item, String(qty)] };
  }

  // 10. seguir
  if (anyMatch(tokens, ['seguir', 'segue', 'siga', 'acompanha'])) {
    return { cmd: 'seguir', args: [] };
  }

  // 11. vem até mim
  if (anyMatch(tokens, ['vem', 'venha', 'vim', 'chega aqui', 'aqui'])) {
    return { cmd: 'vem', args: [] };
  }

  // 12. explorar
  if (anyMatch(tokens, ['explorar', 'explora', 'explore'])) {
    return { cmd: 'explorar', args: [] };
  }

  // 13. cavar/túnel
  if (anyMatch(tokens, ['cavar', 'cava', 'escavar', 'tunel'])) {
    return { cmd: 'cavar', args: [] };
  }

  // 14. ponte
  if (anyMatch(tokens, ['ponte', 'pontes', 'atravessar'])) {
    return { cmd: 'ponte', args: [] };
  }

  // 15. plantar
  if (anyMatch(tokens, ['plantar', 'planta', 'plantacao'])) {
    return { cmd: 'plantar', args: [] };
  }

  // 16. colher
  if (anyMatch(tokens, ['colher', 'colheita', 'colhe'])) {
    return { cmd: 'colher', args: [] };
  }

  // 17. caçar
  if (anyMatch(tokens, ['cacar', 'caca', 'bicho', 'bichos', 'animal', 'animais'])) {
    return { cmd: 'cacar', args: [] };
  }

  // 18. pescar
  if (anyMatch(tokens, ['pescar', 'pesca', 'peixe', 'peixes'])) {
    return { cmd: 'pescar', args: [] };
  }

  // 19. pegar itens do chão (sem material específico casado acima)
  if (anyMatch(tokens, ['pegar', 'pega', 'catar', 'cata']) && anyMatch(tokens, ['chao', 'itens', 'drop', 'drops'])) {
    return { cmd: 'pegar', args: [] };
  }

  // 20. combate
  if (anyMatch(tokens, ['ataca', 'atacar', 'ataque', 'luta', 'lutar', 'mata', 'matar'])) {
    return { cmd: 'ataca', args: [] };
  }

  // 21. modo guarda / defesa de área (depois do combate direto e do !guardar,
  //     pra "guarda"/"guardar" sozinho cair aqui só se não bateu com baú acima)
  if (anyMatch(tokens, ['guarda', 'guardar', 'defender', 'defende', 'proteger', 'protege', 'vigia', 'vigiar'])) {
    return { cmd: 'guarda', args: [] };
  }

  // 22. dormir
  if (anyMatch(tokens, ['dormir', 'dorme', 'sono', 'cama'])) {
    return { cmd: 'dormir', args: [] };
  }

  // 23. status
  if (anyMatch(tokens, ['status', 'vida', 'fome', 'hp'])) {
    return { cmd: 'status', args: [] };
  }

  return null;
}

module.exports = { parseIntent, tokensOf, extractQuantity };
