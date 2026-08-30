// Blueprints simples de construção.
// Cada blueprint é uma lista de camadas (y relativo ao chão onde o bot está),
// e cada camada é uma grade de caracteres. Cada caractere mapeia pra um bloco.
// '.' = nada (não coloca bloco ali)
//
// Isso é propositalmente simples (paredes retas, telhado em degraus) pra dar
// pra construir com mineflayer sem um planejador de construção complexo.
// Dá pra sofisticar depois (janelas, varanda, decoração) sem mudar a arquitetura.

const LEGEND_CASA_GRANDE = {
  W: 'wall', // parede (madeira/pedra, o que tiver disponível)
  F: 'floor', // piso
  D: 'door', // porta
  G: 'glass', // janela
  R: 'roof', // telhado
  T: 'torch', // tocha (iluminação, evita spawn de mob)
};

// Casa grande 9x7, 2 andares, telhado em degraus
function casaGrande() {
  const w = 9;
  const d = 7;
  const layers = [];

  // andar térreo (paredes com porta na frente e janelas nas laterais)
  const groundWalls = [];
  for (let z = 0; z < d; z++) {
    const row = [];
    for (let x = 0; x < w; x++) {
      const isEdge = x === 0 || x === w - 1 || z === 0 || z === d - 1;
      if (!isEdge) {
        row.push('.');
      } else if (z === 0 && x === Math.floor(w / 2)) {
        row.push('D'); // porta na frente, centro
      } else if ((x === 0 || x === w - 1) && z === Math.floor(d / 2)) {
        row.push('G'); // janela lateral
      } else if (z === d - 1 && (x === 2 || x === w - 3)) {
        row.push('G');
      } else {
        row.push('W');
      }
    }
    groundWalls.push(row);
  }

  // piso
  const floor = Array.from({ length: d }, () => Array.from({ length: w }, () => 'F'));

  layers.push({ type: 'floor', grid: floor });
  layers.push({ type: 'wall', grid: groundWalls }); // y+0
  layers.push({ type: 'wall', grid: groundWalls }); // y+1
  layers.push({ type: 'wall', grid: groundWalls }); // y+2 (pé direito alto)

  // telhado em degraus (fica menor a cada camada subindo)
  for (let inset = 0; inset < Math.min(w, d) / 2; inset++) {
    const row = [];
    const grid = [];
    for (let z = 0; z < d; z++) {
      const r = [];
      for (let x = 0; x < w; x++) {
        const onEdge =
          x >= inset && x < w - inset && z >= inset && z < d - inset &&
          (x === inset || x === w - inset - 1 || z === inset || z === d - inset - 1);
        r.push(onEdge ? 'R' : '.');
      }
      grid.push(r);
    }
    layers.push({ type: 'roof', grid });
  }

  return { name: 'casa-grande', width: w, depth: d, legend: LEGEND_CASA_GRANDE, layers, torches: [[1, 1], [w - 2, d - 2]] };
}

// Casa base: casa pequena e discreta 5x5 + alçapão escondido levando a uma
// sala subterrânea 5x5 (a "base secreta")
function casaBase() {
  const w = 5;
  const d = 5;
  const wallRow = (z) => {
    const row = [];
    for (let x = 0; x < w; x++) {
      const isEdge = x === 0 || x === w - 1 || z === 0 || z === d - 1;
      if (!isEdge) row.push('.');
      else if (z === 0 && x === Math.floor(w / 2)) row.push('D');
      else row.push('W');
    }
    return row;
  };

  const floor = Array.from({ length: d }, (_, z) =>
    Array.from({ length: w }, (_, x) => (x === 2 && z === 2 ? 'T' : 'F')) // alçapão fica no centro do piso, marcado como Trapdoor
  );

  const layers = [
    { type: 'floor', grid: floor },
    { type: 'wall', grid: Array.from({ length: d }, (_, z) => wallRow(z)) },
    { type: 'wall', grid: Array.from({ length: d }, (_, z) => wallRow(z)) },
    { type: 'roof', grid: Array.from({ length: d }, () => Array.from({ length: w }, () => 'R')) },
  ];

  return {
    name: 'casa-base',
    width: w,
    depth: d,
    legend: { W: 'wall', F: 'floor', D: 'door', R: 'roof', T: 'trapdoor' },
    layers,
    torches: [[1, 1]],
    // sala secreta fica 4 blocos abaixo do piso, mesma pegada (5x5), acesso pelo alçapão central
    secretRoom: { depthBelow: 4, width: 3, depth: 3 },
  };
}

module.exports = { casaGrande, casaBase };
