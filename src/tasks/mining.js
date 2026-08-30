const { placeTorchIfDark } = require('./survival');

const ALL_ORES = [
  'coal_ore', 'deepslate_coal_ore',
  'iron_ore', 'deepslate_iron_ore',
  'copper_ore', 'deepslate_copper_ore',
  'gold_ore', 'deepslate_gold_ore', 'nether_gold_ore',
  'redstone_ore', 'deepslate_redstone_ore',
  'lapis_ore', 'deepslate_lapis_ore',
  'diamond_ore', 'deepslate_diamond_ore',
  'emerald_ore', 'deepslate_emerald_ore',
  'ancient_debris',
];

const DIAMOND_ORES = ['diamond_ore', 'deepslate_diamond_ore'];

// Loop de mineração: acha o minério mais próximo dentro do raio, vai até lá,
// minera, coleta o drop, e repete. Para quando `state.paused` vira true
// (comando !parar) ou quando não sobra minério nenhum no raio de busca.
async function mineLoop(bot, state, oreList, radius = 48) {
  const { goals } = require('mineflayer-pathfinder');

  while (!state.paused && state.currentTask === 'mining') {
    await placeTorchIfDark(bot);

    const block = bot.findBlock({
      matching: (b) => oreList.includes(b.name),
      maxDistance: radius,
    });

    if (!block) {
      bot.chat(oreList === DIAMOND_ORES
        ? '[Ley] não achei mais diamante por perto, vou parar de procurar aqui'
        : '[Ley] não achei mais minério por perto, terminando por aqui');
      break;
    }

    try {
      // vai até perto do bloco
      await bot.pathfinder.goto(new goals.GoalGetToBlock(block.position.x, block.position.y, block.position.z));

      // garante que tem a ferramenta certa equipada (picareta, do melhor pro pior)
      await equipBestPickaxe(bot);

      await bot.collectBlock.collect(block).catch(async () => {
        // fallback: se o plugin collectblock falhar, minera manualmente
        await bot.dig(block);
      });

      state.stats.mined = (state.stats.mined || 0) + 1;
    } catch (err) {
      bot.chat(`[Ley] deu ruim minerando um bloco (${err.message}), seguindo pro próximo`);
    }

    await sleep(150);
  }

  if (state.currentTask === 'mining') {
    state.currentTask = null;
  }
}

async function equipBestPickaxe(bot) {
  const order = ['netherite_pickaxe', 'diamond_pickaxe', 'iron_pickaxe', 'stone_pickaxe', 'golden_pickaxe', 'wooden_pickaxe'];
  for (const name of order) {
    const item = bot.inventory.items().find((i) => i.name === name);
    if (item) {
      await bot.equip(item, 'hand');
      return true;
    }
  }
  return false; // sem picareta — vai tentar minerar com a mão mesmo (lento)
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

module.exports = { mineLoop, ALL_ORES, DIAMOND_ORES, equipBestPickaxe };
