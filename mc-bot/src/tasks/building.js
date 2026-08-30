const Vec3 = require('vec3');
const { missingMaterials, PALETTE } = require('../utils/materials');
const { gatherItem } = require('./gathering');
const { placeTorchIfDark } = require('./survival');
const { furnishHouse } = require('./furnish');

async function buildHouse(bot, state, blueprint) {
  bot.chat(`[Ley] beleza, vou construir a ${blueprint.name}. Deixa eu checar os materiais...`);

  const missing = missingMaterials(bot, blueprint);
  if (missing.length) {
    bot.chat(`[Ley] falta material: ${missing.map((m) => `${m.need}x ${m.item}`).join(', ')}. Vou buscar antes de construir.`);
    for (const m of missing) {
      if (state.paused) return;
      await gatherItem(bot, state, m.item, m.need);
    }
  }

  const origin = bot.entity.position.floored();
  // ponto de referência: canto da construção fica a 2 blocos na frente do bot
  const dir = getFacingOffset(bot);
  const base = origin.offset(dir.x * 2, 0, dir.z * 2);

  bot.chat('[Ley] material ok (ou o que deu pra achar), começando a construir...');

  let y = 0;
  for (const layer of blueprint.layers) {
    if (state.paused) return;
    await placeLayer(bot, state, layer, base, y, blueprint);
    y++;
  }

  // tochas de iluminação/decoração externas, nos pontos marcados no blueprint
  for (const [tx, tz] of blueprint.torches || []) {
    if (state.paused) return;
    await placeTorchAt(bot, base.offset(tx, 1, tz));
  }

  bot.chat(`[Ley] estrutura da ${blueprint.name} pronta 🏠`);

  // mobília: cama, bancada, fornalha, baú e luz interna — sem isso a casa
  // fica só um casco vazio
  if (!state.paused) {
    await furnishHouse(bot, state, base, blueprint);
  }

  state.currentTask = null;
}

function getFacingOffset(bot) {
  const yaw = bot.entity.yaw;
  const x = -Math.sin(yaw);
  const z = Math.cos(yaw);
  return { x: Math.round(x), z: Math.round(z) };
}

async function placeLayer(bot, state, layer, base, yOffset, blueprint) {
  const { goals } = require('mineflayer-pathfinder');

  for (let z = 0; z < layer.grid.length; z++) {
    for (let x = 0; x < layer.grid[z].length; x++) {
      if (state.paused) return;
      const cell = layer.grid[z][x];
      if (cell === '.') continue;

      const role = roleFor(cell, blueprint);
      const itemName = pickAvailableItem(bot, role);
      if (!itemName) continue; // sem material pra essa peça específica, pula (melhor que travar)

      const targetPos = base.offset(x, yOffset, z);
      const belowBlock = bot.blockAt(targetPos.offset(0, -1, 0));
      if (!belowBlock) continue;

      // já tem bloco lá (ex: chão natural)? só sobrescreve se for necessário (evita perda de tempo)
      const existing = bot.blockAt(targetPos);
      if (existing && existing.name !== 'air' && cell !== 'D') continue;

      try {
        await placeAt(bot, itemName, targetPos, belowBlock);
      } catch (_) {
        // posição inacessível, tenta se aproximar e de novo, uma vez
        try {
          await bot.pathfinder.goto(new goals.GoalNear(targetPos.x, targetPos.y, targetPos.z, 2));
          await placeAt(bot, itemName, targetPos, belowBlock);
        } catch (_) {
          // segue o baile, essa peça fica faltando
        }
      }
    }
  }
}

function roleFor(cell, blueprint) {
  const map = { W: 'wall', F: 'floor', R: 'roof', D: 'door', G: 'glass', T: 'torch' };
  return map[cell] || blueprint.legend[cell];
}

function pickAvailableItem(bot, role) {
  const options = PALETTE[role] || [];
  for (const name of options) {
    const item = bot.inventory.items().find((i) => i.name === name);
    if (item) return name;
  }
  return null;
}

async function placeAt(bot, itemName, targetPos, refBlock) {
  const item = bot.inventory.items().find((i) => i.name === itemName);
  if (!item) return;
  await bot.equip(item, 'hand');
  const offset = targetPos.minus(refBlock.position);
  await bot.placeBlock(refBlock, offset);
}

async function placeTorchAt(bot, pos) {
  try {
    const torch = bot.inventory.items().find((i) => i.name === 'torch');
    if (!torch) return;
    const ref = bot.blockAt(pos.offset(0, -1, 0));
    if (!ref) return;
    await bot.equip(torch, 'hand');
    await bot.placeBlock(ref, new Vec3(0, 1, 0));
  } catch (_) {}
}

module.exports = { buildHouse };
