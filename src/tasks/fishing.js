// Pesca: precisa de vara de pescar equipada e estar perto de água.
// mineflayer tem bot.fish() nativo que já cuida da física da isca/puxada,
// só precisamos garantir que o bot está posicionado de frente pra água.
async function fish(bot, state, rounds = 5) {
  const rod = bot.inventory.items().find((i) => i.name === 'fishing_rod');
  if (!rod) {
    bot.chat('[Ley] não tenho vara de pescar');
    return;
  }

  const waterBlock = bot.findBlock({ matching: (b) => b.name === 'water', maxDistance: 8 });
  if (!waterBlock) {
    bot.chat('[Ley] não tem água por perto pra pescar');
    return;
  }

  await bot.equip(rod, 'hand');
  bot.chat('[Ley] pescando...');

  let caught = 0;
  for (let i = 0; i < rounds; i++) {
    if (state.paused) return;
    try {
      await bot.lookAt(waterBlock.position.offset(0.5, 0, 0.5));
      await bot.fish();
      caught++;
    } catch (err) {
      // linha se soltou / interrompida, tenta de novo uma vez
      continue;
    }
  }

  bot.chat(`[Ley] pesquei ${caught} vez(es)`);
}

module.exports = { fish };
