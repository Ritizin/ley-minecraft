const { goals } = require('mineflayer-pathfinder');

const CROPS = {
  wheat: { seed: 'wheat_seeds', matureAge: 7 },
  carrots: { seed: 'carrot', matureAge: 7 },
  potatoes: { seed: 'potato', matureAge: 7 },
  beetroots: { seed: 'beetroot_seeds', matureAge: 3 },
};

const SAPLINGS = ['oak_sapling', 'spruce_sapling', 'birch_sapling', 'jungle_sapling', 'acacia_sapling', 'dark_oak_sapling'];
const TAMEABLE_FOOD_MOBS = ['cow', 'pig', 'chicken', 'sheep', 'rabbit'];

// Planta o que tiver de semente/muda no inventário em terra arada / grama por perto
async function plant(bot, state) {
  const seedItem = bot.inventory.items().find((i) => Object.values(CROPS).some((c) => c.seed === i.name) || SAPLINGS.includes(i.name));
  if (!seedItem) {
    bot.chat('[Ley] não tenho semente ou muda pra plantar');
    return;
  }

  const isSapling = SAPLINGS.includes(seedItem.name);
  const groundNames = isSapling ? ['grass_block', 'dirt'] : ['farmland'];

  let planted = 0;
  const spots = bot.findBlocks({
    matching: (b) => groundNames.includes(b.name),
    maxDistance: 8,
    count: 6,
  });

  for (const pos of spots) {
    if (state.paused) return;
    const above = bot.blockAt(pos.offset(0, 1, 0));
    if (!above || above.name !== 'air') continue;
    try {
      await bot.pathfinder.goto(new goals.GoalNear(pos.x, pos.y, pos.z, 2));
      await bot.equip(seedItem, 'hand');
      await bot.placeBlock(bot.blockAt(pos), require('vec3')(0, 1, 0));
      planted++;
    } catch (_) {
      // spot ocupado ou inacessível, tenta o próximo
    }
  }

  bot.chat(planted > 0 ? `[Ley] plantei ${planted} muda(s)/semente(s)` : '[Ley] não achei um lugar bom pra plantar por perto');
}

// Colhe plantações maduras num raio pequeno
async function harvest(bot, state) {
  let collected = 0;
  const matureCropNames = Object.keys(CROPS);

  for (let i = 0; i < 24; i++) {
    if (state.paused) return;
    const block = bot.findBlock({
      matching: (b) => matureCropNames.includes(b.name) && b.getProperties()?.age >= (CROPS[b.name]?.matureAge ?? 7),
      maxDistance: 16,
    });
    if (!block) break;
    try {
      await bot.pathfinder.goto(new goals.GoalGetToBlock(block.position.x, block.position.y, block.position.z));
      await bot.dig(block);
      collected++;
    } catch (_) {
      break;
    }
  }

  bot.chat(collected > 0 ? `[Ley] colhi ${collected} planta(s)` : '[Ley] não achei plantação madura por perto');
}

// Caça mob de comida (vaca/porco/galinha) só se a comida no inventário estiver baixa
async function hunt(bot, state) {
  const foodCount = bot.inventory.items().filter((i) => i.name.includes('beef') || i.name.includes('porkchop') || i.name.includes('chicken') || i.name.includes('mutton') || i.name.includes('bread') || i.name.includes('carrot') || i.name.includes('potato')).reduce((a, i) => a + i.count, 0);

  const target = bot.nearestEntity((e) => e.type === 'mob' && TAMEABLE_FOOD_MOBS.includes(e.name) && e.position.distanceTo(bot.entity.position) < 24);
  if (!target) {
    bot.chat('[Ley] não vejo bicho de caça por perto');
    return;
  }

  bot.chat(`[Ley] indo caçar ${target.name} (tenho ${foodCount} comida no inventário)`);
  try {
    await bot.pathfinder.goto(new goals.GoalNear(target.position.x, target.position.y, target.position.z, 1));
    await bot.pvp.attack(target);
  } catch (_) {
    bot.chat('[Ley] o bicho fugiu ou não consegui chegar nele');
  }
}

module.exports = { plant, harvest, hunt, CROPS, SAPLINGS };
