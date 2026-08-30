const { goals } = require('mineflayer-pathfinder');

// Crafta um item genérico pelo nome. Se precisar de mesa de trabalho e não tiver
// uma por perto, tenta craftar/colocar uma (se tiver madeira sobrando).
async function craftItem(bot, state, itemName, qty = 1) {
  const itemData = bot.registry.itemsByName[itemName];
  if (!itemData) {
    bot.chat(`[Ley] não conheço um item chamado "${itemName}"`);
    return;
  }

  let table = bot.findBlock({ matching: (b) => b.name === 'crafting_table', maxDistance: 16 });
  let recipes = bot.recipesFor(itemData.id, null, 1, table);

  if (!recipes.length && !table) {
    // tenta craftar sem mesa (receitas 2x2) primeiro
    recipes = bot.recipesFor(itemData.id, null, 1, null);
  }

  if (!recipes.length) {
    // não tem receita disponível sem mesa — tenta montar/colocar uma mesa de trabalho
    const placed = await ensureCraftingTable(bot);
    if (placed) {
      table = bot.findBlock({ matching: (b) => b.name === 'crafting_table', maxDistance: 4 });
      recipes = bot.recipesFor(itemData.id, null, 1, table);
    }
  }

  if (!recipes.length) {
    bot.chat(`[Ley] não consigo craftar ${itemName} agora (falta material ou receita precisa de mesa)`);
    return;
  }

  try {
    if (table) {
      await bot.pathfinder.goto(new goals.GoalNear(table.position.x, table.position.y, table.position.z, 2));
    }
    await bot.craft(recipes[0], qty, table || null);
    bot.chat(`[Ley] craftei ${qty}x ${itemName}`);
  } catch (err) {
    bot.chat(`[Ley] não consegui craftar ${itemName}: ${err.message}`);
  }
}

async function ensureCraftingTable(bot) {
  const existing = bot.inventory.items().find((i) => i.name === 'crafting_table');
  if (!existing) return false;
  try {
    const refBlock = bot.blockAt(bot.entity.position.offset(1, -1, 0));
    if (!refBlock || refBlock.name === 'air') return false;
    await bot.equip(existing, 'hand');
    await bot.placeBlock(refBlock, require('vec3')(0, 1, 0));
    return true;
  } catch (_) {
    return false;
  }
}

// Funde item numa fornalha (precisa de fornalha por perto + combustível)
async function smelt(bot, state, itemName, qty = 1) {
  const furnace = bot.findBlock({ matching: (b) => b.name === 'furnace' || b.name === 'blast_furnace', maxDistance: 16 });
  if (!furnace) {
    bot.chat('[Ley] não tem fornalha por perto');
    return;
  }

  const rawItem = bot.inventory.items().find((i) => i.name === itemName);
  const fuel = bot.inventory.items().find((i) => ['coal', 'charcoal', 'oak_planks', 'lava_bucket'].includes(i.name));
  if (!rawItem) {
    bot.chat(`[Ley] não tenho ${itemName} pra fundir`);
    return;
  }
  if (!fuel) {
    bot.chat('[Ley] não tenho combustível (carvão/madeira) pra fornalha');
    return;
  }

  try {
    await bot.pathfinder.goto(new goals.GoalNear(furnace.position.x, furnace.position.y, furnace.position.z, 2));
    const furnaceWindow = await bot.openFurnace(furnace);
    await furnaceWindow.putFuel(fuel.type, null, fuel.count > 8 ? 8 : fuel.count);
    await furnaceWindow.putInput(rawItem.type, null, Math.min(qty, rawItem.count));
    bot.chat(`[Ley] coloquei ${itemName} pra fundir, volto aqui daqui a pouco pra pegar`);

    setTimeout(async () => {
      try {
        const out = furnaceWindow.outputItem();
        if (out) await furnaceWindow.takeOutput();
      } catch (_) {}
      furnaceWindow.close();
    }, 20000);
  } catch (err) {
    bot.chat(`[Ley] deu erro na fundição: ${err.message}`);
  }
}

module.exports = { craftItem, smelt };
