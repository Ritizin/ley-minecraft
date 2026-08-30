const { goals } = require('mineflayer-pathfinder');
const { pickupNearby } = require('./storage');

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

// Caça mob(s) de comida (vaca/porco/galinha/carneiro/coelho) até ter comida
// suficiente no inventário — nunca para no primeiro bicho: se ainda faltar
// comida, vai atrás do próximo automaticamente.
async function hunt(bot, state, targetFoodCount = 16) {
  const FOOD_ITEM_HINTS = ['beef', 'porkchop', 'chicken', 'mutton', 'rabbit'];
  const countFood = () =>
    bot.inventory.items()
      .filter((i) => FOOD_ITEM_HINTS.some((f) => i.name.includes(f)))
      .reduce((a, i) => a + i.count, 0);

  if (countFood() >= targetFoodCount) {
    bot.chat(`[Ley] já tenho ${countFood()} de comida guardada, não preciso caçar agora`);
    return;
  }

  bot.chat(`[Ley] vou caçar até ter uns ${targetFoodCount} de comida (tenho ${countFood()} agora)`);

  let attempts = 0;
  while (countFood() < targetFoodCount && attempts < 15) {
    if (state.paused) return;
    attempts++;

    const target = bot.nearestEntity(
      (e) => e.type === 'mob' && TAMEABLE_FOOD_MOBS.includes(e.name) && e.position.distanceTo(bot.entity.position) < 32
    );
    if (!target) {
      bot.chat('[Ley] não acho mais bicho de caça por perto');
      break;
    }

    try {
      await bot.pathfinder.goto(new goals.GoalNear(target.position.x, target.position.y, target.position.z, 2));
      await huntOne(bot, target);
      await pickupNearby(bot, state, 6).catch(() => {});
    } catch (_) {
      // bicho fugiu, morreu de outro jeito, ou ficou inacessível — tenta o próximo
    }
  }

  bot.chat(`[Ley] terminei de caçar por aqui, tenho ${countFood()} de comida agora`);
}

// Ataca um alvo específico e só resolve quando o combate contra ELE terminar
// (morreu, fugiu, ou o bot desistiu) — sem isso o loop de cima avançaria pro
// próximo bicho antes de terminar o atual.
function huntOne(bot, target) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      try { bot.pvp.removeListener('stoppedAttacking', onStop); } catch (_) {}
      resolve();
    };
    const onStop = () => finish();
    try {
      bot.pvp.once('stoppedAttacking', onStop);
    } catch (_) {}
    bot.pvp.attack(target);
    // segurança: se o evento não disparar por algum motivo, não trava pra sempre
    setTimeout(finish, 10000);
  });
}

module.exports = { plant, harvest, hunt, CROPS, SAPLINGS };
