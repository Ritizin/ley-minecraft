const LOG_BLOCKS = ['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log'];
const STONE_BLOCKS = ['stone', 'cobblestone', 'deepslate'];

async function gatherItem(bot, state, itemName, quantity) {
  const { goals } = require('mineflayer-pathfinder');

  if (itemName === 'wood_logs') {
    // pedido de madeira "crua" (log), sem virar tábua — corta árvore(s)
    // inteira(s) até bater a quantidade, nunca para no primeiro bloco
    bot.chat(`[Ley] beleza, vou cortar madeira até ter ${quantity} tora(s)`);
    await gatherLogsAtLeast(bot, quantity);
    const have = bot.inventory.items().filter((i) => LOG_BLOCKS.includes(i.name)).reduce((a, i) => a + i.count, 0);
    bot.chat(`[Ley] consegui ${have} de madeira`);
    return;
  }

  if (itemName === 'oak_planks' || itemName.endsWith('_planks')) {
    // planks vem de madeira crua + craft. Primeiro garante logs, depois crafta.
    await gatherLogsAtLeast(bot, quantityToLogs(quantity));
    await craftPlanksFromLogs(bot, quantity);
    return;
  }

  if (itemName === 'cobblestone' || itemName === 'stone') {
    bot.chat(`[Ley] indo minerar ${quantity} de pedra`);
    await gatherBlocks(bot, STONE_BLOCKS, quantity);
    const have = bot.inventory.items().filter((i) => STONE_BLOCKS.includes(i.name)).reduce((a, i) => a + i.count, 0);
    bot.chat(`[Ley] consegui ${have} de pedra`);
    return;
  }

  if (itemName === 'coal') {
    const have = () => bot.inventory.items().filter((i) => i.name === 'coal').reduce((a, i) => a + i.count, 0);
    if (have() >= quantity) return;
    bot.chat(`[Ley] indo minerar carvão`);
    await gatherBlocks(bot, ['coal_ore', 'deepslate_coal_ore'], quantity, have);
    return;
  }

  if (itemName === 'torch') {
    // tocha = carvão/graveto + stick, tenta craftar; se não tiver carvão, minera um pouco de coal_ore
    await ensureTorches(bot, quantity);
    return;
  }

  if (itemName.includes('door') || itemName.includes('trapdoor') || itemName.includes('stairs') || itemName.includes('glass')) {
    // itens que dependem de crafting mais elaborado (ou fornalha, no caso do vidro):
    // por ora avisa no chat, não bloqueia a construção (usa fallback de bloco cheio no lugar)
    bot.chat(`[Ley] ainda não sei fabricar ${itemName} sozinho, vou usar um bloco substituto por enquanto`);
    return;
  }

  bot.chat(`[Ley] não sei como conseguir ${itemName} ainda`);
}

function quantityToLogs(plankQty) {
  // 1 log -> 4 planks
  return Math.ceil(plankQty / 4);
}

async function gatherLogsAtLeast(bot, qty) {
  const have = () => bot.inventory.items().filter((i) => LOG_BLOCKS.includes(i.name)).reduce((a, i) => a + i.count, 0);
  await gatherBlocks(bot, LOG_BLOCKS, qty, have);
}

async function gatherBlocks(bot, blockNames, qty, haveFn) {
  const { goals } = require('mineflayer-pathfinder');
  const haveCount = haveFn || (() => bot.inventory.items().filter((i) => blockNames.includes(i.name)).reduce((a, i) => a + i.count, 0));

  let attempts = 0;
  while (haveCount() < qty && attempts < qty + 20) {
    attempts++;
    const block = bot.findBlock({ matching: (b) => blockNames.includes(b.name), maxDistance: 64 });
    if (!block) {
      bot.chat(`[Ley] não achei mais ${blockNames[0]} por perto pra completar o material`);
      break;
    }
    try {
      await bot.pathfinder.goto(new goals.GoalGetToBlock(block.position.x, block.position.y, block.position.z));
      await bot.dig(block);
    } catch (_) {
      // ignora e tenta o próximo bloco
    }
  }
}

async function craftPlanksFromLogs(bot, qty) {
  const plankRecipeItem = bot.registry.itemsByName['oak_planks'];
  if (!plankRecipeItem) return;
  const recipes = bot.recipesFor(plankRecipeItem.id, null, 1, null);
  if (!recipes.length) return;
  const times = Math.ceil(qty / 4);
  try {
    await bot.craft(recipes[0], times, null);
  } catch (_) {
    // sem mesa de trabalho por perto ou sem log suficiente — deixa quieto, o plano de material vai reavaliar depois
  }
}

async function ensureTorches(bot, qty) {
  const have = () => bot.inventory.items().filter((i) => i.name === 'torch').reduce((a, i) => a + i.count, 0);
  if (have() >= qty) return;

  const coal = bot.inventory.items().find((i) => i.name === 'coal' || i.name === 'charcoal');
  const torchItem = bot.registry.itemsByName['torch'];
  if (coal && torchItem) {
    const recipes = bot.recipesFor(torchItem.id, null, 1, null);
    if (recipes.length) {
      try {
        await bot.craft(recipes[0], Math.ceil((qty - have()) / 4), null);
        return;
      } catch (_) {}
    }
  }

  // sem carvão: minera um pouco de coal_ore
  await gatherBlocks(bot, ['coal_ore', 'deepslate_coal_ore'], 3);
}

module.exports = { gatherItem, LOG_BLOCKS, STONE_BLOCKS };
