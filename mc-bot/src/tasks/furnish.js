// Mobília e utilidades pra deixar a construção "funcional" de verdade, e não
// só um casco de paredes: bancada de trabalho, fornalha, baú(s) organizados,
// cama pra fixar o spawn e iluminação interna/externa (evita mob spawnando
// dentro/perto de casa). Chamado automaticamente no final de buildHouse().

const Vec3 = require('vec3');
const { goals } = require('mineflayer-pathfinder');
const { gatherItem } = require('./gathering');
const { craftItem } = require('./crafting');

const FURNITURE = [
  { name: 'crafting_table', label: 'bancada de trabalho' },
  { name: 'furnace', label: 'fornalha' },
  { name: 'chest', label: 'baú' },
];

async function furnishHouse(bot, state, base, blueprint) {
  bot.chat('[Ley] casca pronta, agora vou deixar tudo funcional lá dentro (cama, bancada, fornalha e baú)...');

  // ponto de referência dentro da casa: um pouco pra dentro do canto de origem
  const interior = base.offset(1, 0, 1);

  await ensureFurniturePiece(bot, state, 'crafting_table', interior.offset(0, 0, 0), 'bancada de trabalho');
  await ensureFurniturePiece(bot, state, 'furnace', interior.offset(1, 0, 0), 'fornalha');
  await ensureFurniturePiece(bot, state, 'chest', interior.offset(0, 0, 1), 'baú');
  await ensureBed(bot, state, interior.offset(2, 0, 0));
  await lightInterior(bot, state, base, blueprint);

  bot.chat('[Ley] pronto, já arrumei os baús, a cama, a bancada e a fornalha lá dentro. Só colar!');
}

async function ensureFurniturePiece(bot, state, itemName, pos, label) {
  if (state.paused) return;
  let item = bot.inventory.items().find((i) => i.name === itemName);

  if (!item) {
    bot.chat(`[Ley] não tenho ${label}, vou craftar/buscar material antes de colocar`);
    const ok = await tryCraftFurniture(bot, state, itemName);
    if (!ok) {
      bot.chat(`[Ley] não consegui preparar ${label} agora, deixo pra depois`);
      return;
    }
    item = bot.inventory.items().find((i) => i.name === itemName);
    if (!item) return;
  }

  await placeFurnitureAt(bot, state, item, pos, label);
}

async function tryCraftFurniture(bot, state, itemName) {
  try {
    if (itemName === 'crafting_table') {
      const planks = bot.inventory.items().filter((i) => i.name.endsWith('_planks')).reduce((a, i) => a + i.count, 0);
      if (planks < 4) await gatherItem(bot, state, 'oak_planks', 8);
      await craftItem(bot, state, 'crafting_table', 1);
      return !!bot.inventory.items().find((i) => i.name === 'crafting_table');
    }

    if (itemName === 'furnace') {
      const cobble = bot.inventory.items().filter((i) => i.name === 'cobblestone').reduce((a, i) => a + i.count, 0);
      if (cobble < 8) await gatherItem(bot, state, 'cobblestone', 8);
      await craftItem(bot, state, 'furnace', 1);
      return !!bot.inventory.items().find((i) => i.name === 'furnace');
    }

    if (itemName === 'chest') {
      const planks = bot.inventory.items().filter((i) => i.name.endsWith('_planks')).reduce((a, i) => a + i.count, 0);
      if (planks < 8) await gatherItem(bot, state, 'oak_planks', 8);
      await craftItem(bot, state, 'chest', 1);
      return !!bot.inventory.items().find((i) => i.name === 'chest');
    }
  } catch (_) {
    return false;
  }
  return false;
}

async function placeFurnitureAt(bot, state, item, pos, label) {
  try {
    const refBlock = bot.blockAt(pos.offset(0, -1, 0));
    if (!refBlock || refBlock.name === 'air') return;
    const existing = bot.blockAt(pos);
    if (existing && existing.name === item.name) return; // já tem um ali

    if (bot.entity.position.distanceTo(pos) > 3) {
      await bot.pathfinder.goto(new goals.GoalNear(pos.x, pos.y, pos.z, 2));
    }
    await bot.equip(item, 'hand');
    await bot.placeBlock(refBlock, new Vec3(0, 1, 0));
  } catch (_) {
    // posição ocupada/inacessível — não trava a construção por causa disso
    bot.chat(`[Ley] não deu pra encaixar ${label} bem ali, mas o resto tá ok`);
  }
}

// Cama: tenta craftar com lã que já tiver; se não tiver lã nenhuma, tosquia
// (ou abate) uma ovelha próxima antes de desistir.
async function ensureBed(bot, state, pos) {
  if (state.paused) return;
  let bed = bot.inventory.items().find((i) => i.name.endsWith('_bed'));

  if (!bed) {
    const wool = bot.inventory.items().filter((i) => i.name.endsWith('_wool')).reduce((a, i) => a + i.count, 0);
    if (wool < 3) {
      const gotWool = await getWoolFromSheep(bot, 3 - wool);
      if (!gotWool) {
        bot.chat('[Ley] não achei lã nem ovelha por perto pra fazer cama agora, fica pra próxima');
        return;
      }
    }
    try {
      await craftItem(bot, state, 'white_bed', 1);
    } catch (_) {}
    bed = bot.inventory.items().find((i) => i.name.endsWith('_bed'));
    if (!bed) return;
  }

  await placeFurnitureAt(bot, state, bed, pos, 'cama');
}

async function getWoolFromSheep(bot, needed) {
  const sheep = bot.nearestEntity((e) => e.name === 'sheep' && e.position.distanceTo(bot.entity.position) < 32);
  if (!sheep) return false;

  try {
    await bot.pathfinder.goto(new goals.GoalNear(sheep.position.x, sheep.position.y, sheep.position.z, 2));
    const shears = bot.inventory.items().find((i) => i.name === 'shears');
    if (shears) {
      await bot.equip(shears, 'hand');
      await bot.activateEntity(sheep);
    } else {
      // sem tesoura: abate mesmo (também dropa lã em quantidade menor)
      bot.pvp.attack(sheep);
      await new Promise((resolve) => setTimeout(resolve, 4000));
    }
  } catch (_) {
    return false;
  }

  const wool = bot.inventory.items().filter((i) => i.name.endsWith('_wool')).reduce((a, i) => a + i.count, 0);
  return wool >= needed;
}

// Coloca tochas nas paredes internas se a luz estiver baixa (interior escuro
// vira spawn de mob mesmo com telhado) — além das tochas externas que o
// blueprint já define.
async function lightInterior(bot, state, base, blueprint) {
  const { placeTorchIfDark } = require('./survival');
  const spots = [base.offset(1, 1, 1), base.offset(Math.max(1, (blueprint.width || 3) - 2), 1, Math.max(1, (blueprint.depth || 3) - 2))];
  for (const spot of spots) {
    if (state.paused) return;
    try {
      if (bot.entity.position.distanceTo(spot) > 4) {
        await bot.pathfinder.goto(new goals.GoalNear(spot.x, spot.y, spot.z, 2));
      }
      await placeTorchIfDark(bot);
    } catch (_) {}
  }
}

module.exports = { furnishHouse };
