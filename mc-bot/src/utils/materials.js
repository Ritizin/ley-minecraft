// Paleta de blocos "reais" do Minecraft usados pra cada papel do blueprint.
// A ordem é a ordem de preferência (o bot tenta usar o primeiro que já tiver
// no inventário; se não tiver nenhum, ele sabe que precisa ir buscar o primeiro
// da lista, que é sempre o mais fácil de conseguir).
const PALETTE = {
  wall: ['oak_planks', 'cobblestone', 'stone'],
  floor: ['oak_planks', 'cobblestone'],
  roof: ['spruce_stairs', 'cobblestone_stairs', 'oak_planks'],
  door: ['oak_door'],
  glass: ['glass'],
  torch: ['torch'],
  trapdoor: ['oak_trapdoor'],
};

function countLayer(grid) {
  const counts = {};
  for (const row of grid) {
    for (const cell of row) {
      if (cell === '.') continue;
      counts[cell] = (counts[cell] || 0) + 1;
    }
  }
  return counts;
}

// Soma quantos blocos de cada "papel" (wall, floor, roof...) o blueprint inteiro precisa
function totalsForBlueprint(blueprint) {
  const totals = {};
  for (const layer of blueprint.layers) {
    const c = countLayer(layer.grid);
    for (const [role, n] of Object.entries(c)) {
      totals[role] = (totals[role] || 0) + n;
    }
  }
  return totals;
}

// Roles do blueprint usam letras (W,F,R,D,G,T) — mapeia letra -> role -> item real
const ROLE_BY_LETTER = { W: 'wall', F: 'floor', R: 'roof', D: 'door', G: 'glass', T: 'torch' };

function materialPlan(blueprint) {
  const totalsByLetter = totalsForBlueprint(blueprint);
  const plan = [];
  for (const [letter, qty] of Object.entries(totalsByLetter)) {
    const role = ROLE_BY_LETTER[letter] || blueprint.legend[letter];
    const options = PALETTE[role] || [];
    plan.push({ role, qty, options });
  }
  return plan;
}

function countInInventory(bot, itemNames) {
  let total = 0;
  for (const item of bot.inventory.items()) {
    if (itemNames.includes(item.name)) total += item.count;
  }
  return total;
}

// Compara o plano de materiais com o inventário atual e devolve o que falta.
// Pra cada "role" (parede, piso...), escolhe o item que o bot já tem em maior
// quantidade entre as opções; se não tiver nenhum, marca falta do primeiro da lista.
function missingMaterials(bot, blueprint) {
  const plan = materialPlan(blueprint);
  const missing = [];
  for (const entry of plan) {
    const have = countInInventory(bot, entry.options);
    if (have < entry.qty) {
      const chosenItem = entry.options[0];
      missing.push({ role: entry.role, item: chosenItem, need: entry.qty - have });
    }
  }
  return missing;
}

module.exports = { PALETTE, materialPlan, missingMaterials, countInInventory, ROLE_BY_LETTER };
