const { goals } = require('mineflayer-pathfinder');

// Guarda tudo que puder no baú mais próximo (deixa 1 stack de comida e ferramentas equipadas fora)
const KEEP_EQUIPPED = ['pickaxe', 'sword', 'axe', 'shovel', 'hoe'];

async function depositToChest(bot, state) {
  const chestBlock = bot.findBlock({ matching: (b) => b.name === 'chest' || b.name === 'barrel', maxDistance: 24 });
  if (!chestBlock) {
    bot.chat('[Ley] não achei baú por perto');
    return;
  }

  try {
    await bot.pathfinder.goto(new goals.GoalNear(chestBlock.position.x, chestBlock.position.y, chestBlock.position.z, 2));
    const chest = await bot.openContainer(chestBlock);

    let deposited = 0;
    for (const item of bot.inventory.items()) {
      const isTool = KEEP_EQUIPPED.some((t) => item.name.includes(t));
      const isFood = item.name.includes('cooked') || item.name === 'bread' || item.name === 'apple';
      if (isTool || isFood) continue;
      try {
        await chest.deposit(item.type, null, item.count);
        deposited += item.count;
      } catch (_) {
        // baú cheio ou item não encaixa, segue pro próximo
      }
    }

    chest.close();
    bot.chat(deposited > 0 ? `[Ley] guardei ${deposited} itens no baú` : '[Ley] não tinha nada útil pra guardar');
  } catch (err) {
    bot.chat(`[Ley] não consegui abrir o baú: ${err.message}`);
  }
}

// Vai até itens dropados no chão perto e pega
async function pickupNearby(bot, state, radius = 12) {
  const drops = Object.values(bot.entities).filter(
    (e) => e.name === 'item' && e.position.distanceTo(bot.entity.position) < radius
  );

  if (!drops.length) {
    bot.chat('[Ley] não vejo item nenhum no chão por perto');
    return;
  }

  let picked = 0;
  for (const drop of drops) {
    if (state.paused) return;
    try {
      await bot.pathfinder.goto(new goals.GoalNear(drop.position.x, drop.position.y, drop.position.z, 1));
      picked++;
    } catch (_) {
      // item sumiu (outro jogador/mob pegou) ou inacessível
    }
  }
  bot.chat(`[Ley] passei perto de ${picked} item(ns) no chão pra pegar`);
}

module.exports = { depositToChest, pickupNearby };
