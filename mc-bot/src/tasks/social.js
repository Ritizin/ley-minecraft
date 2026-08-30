const { goals } = require('mineflayer-pathfinder');

async function giveItem(bot, state, username, itemName, qty = 1) {
  const target = bot.players[username]?.entity;
  const item = bot.inventory.items().find((i) => i.name === itemName);
  if (!item) {
    bot.chat(`[Ley] não tenho ${itemName} pra te dar`);
    return;
  }
  if (!target) {
    bot.chat('[Ley] não tô te vendo, chega perto que eu jogo o item');
    return;
  }
  try {
    await bot.pathfinder.goto(new goals.GoalNear(target.position.x, target.position.y, target.position.z, 2));
    await bot.tossStack(item.type ? item : item, Math.min(qty, item.count));
    bot.chat(`[Ley] toma, ${qty}x ${itemName}`);
  } catch (err) {
    bot.chat(`[Ley] não consegui te dar: ${err.message}`);
  }
}

async function dropItem(bot, state, itemName, qty = 1) {
  const item = bot.inventory.items().find((i) => i.name === itemName);
  if (!item) {
    bot.chat(`[Ley] não tenho ${itemName}`);
    return;
  }
  try {
    await bot.toss(item.type, null, Math.min(qty, item.count));
    bot.chat(`[Ley] dropei ${qty}x ${itemName}`);
  } catch (err) {
    bot.chat(`[Ley] não consegui dropar: ${err.message}`);
  }
}

async function equipItem(bot, state, itemName) {
  const item = bot.inventory.items().find((i) => i.name === itemName || i.name.includes(itemName));
  if (!item) {
    bot.chat(`[Ley] não tenho ${itemName}`);
    return;
  }
  const dest = item.name.includes('helmet') ? 'head'
    : item.name.includes('chestplate') ? 'torso'
    : item.name.includes('leggings') ? 'legs'
    : item.name.includes('boots') ? 'feet'
    : 'hand';
  try {
    await bot.equip(item, dest);
    bot.chat(`[Ley] equipei ${item.name}`);
  } catch (err) {
    bot.chat(`[Ley] não consegui equipar: ${err.message}`);
  }
}

async function sleep(bot, state) {
  const bed = bot.findBlock({ matching: (b) => b.name.includes('bed'), maxDistance: 16 });
  if (!bed) {
    bot.chat('[Ley] não achei cama por perto');
    return;
  }
  try {
    await bot.pathfinder.goto(new goals.GoalNear(bed.position.x, bed.position.y, bed.position.z, 1));
    await bot.sleep(bed);
    bot.chat('[Ley] dormindo... zzz');
  } catch (err) {
    bot.chat(`[Ley] não consegui dormir agora: ${err.message}`);
  }
}

module.exports = { giveItem, dropItem, equipItem, sleep };
