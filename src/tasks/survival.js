const autoeatModule = require('mineflayer-auto-eat');
// A forma exportada por 'mineflayer-auto-eat' mudou entre versões: em builds
// antigos o módulo em si já é a função de plugin, em outros vem dentro de
// `.plugin`, e na reescrita mais recente (ESM) vem como `.loader`. Resolvemos
// aqui pra não depender de qual dessas versões acabou sendo instalada.
const autoeat =
  typeof autoeatModule === 'function'
    ? autoeatModule
    : autoeatModule.plugin || autoeatModule.loader || autoeatModule.default;

if (typeof autoeat !== 'function') {
  throw new Error(
    "[Ley] não consegui achar a função de plugin dentro de 'mineflayer-auto-eat'. " +
    'Rode `npm ls mineflayer-auto-eat` pra ver a versão instalada.'
  );
}

const { plugin: pvp } = require('mineflayer-pvp');
const Vec3 = require('vec3');

const HOSTILE_MOBS = new Set([
  'zombie', 'skeleton', 'spider', 'cave_spider', 'creeper', 'enderman',
  'witch', 'husk', 'stray', 'drowned', 'phantom', 'zombie_villager',
  'silverfish', 'slime', 'magma_cube', 'piglin_brute', 'hoglin', 'zoglin',
  'pillager', 'vindicator', 'evoker', 'ravager', 'blaze',
]);

function setupSurvival(bot, state) {
  bot.loadPlugin(autoeat);
  bot.loadPlugin(pvp);

  // --- Auto-comer quando a fome/saúde cai ---
  // (setupSurvival já é chamado de dentro do 'spawn' no index.js, então o bot já
  // spawnou e bot.autoEat já existe aqui — não precisa esperar outro evento)
  bot.autoEat.options = {
    priority: 'foodPoints',
    startAt: 16, // começa a comer antes de ficar crítico
    bannedFood: ['rotten_flesh', 'spider_eye', 'poisonous_potato', 'pufferfish'],
  };
  bot.autoEat.enable();

  bot.on('autoeat_started', () => {
    bot.chat('[Ley] tô com fome, vou comer rapidinho');
  });

  // --- Combate automático contra mobs hostis próximos ---
  let lastWarn = 0;
  bot.on('physicTick', () => {
    if (state.paused) return;
    if (bot.pvp.target) return; // já lutando

    const health = bot.health ?? 20;
    const nearestHostile = bot.nearestEntity(
      (e) => e.type === 'mob' && HOSTILE_MOBS.has(e.name) && e.position.distanceTo(bot.entity.position) < 8
    );

    if (!nearestHostile) return;

    if (health <= 8) {
      // saúde baixa: prioriza fugir em vez de lutar
      fleeFrom(bot, nearestHostile);
      if (Date.now() - lastWarn > 5000) {
        bot.chat('[Ley] tô com pouca vida, fugindo ao invés de lutar');
        lastWarn = Date.now();
      }
      return;
    }

    // saúde ok: revida
    bot.pvp.attack(nearestHostile);
  });

  // --- Nunca deixa a saúde chegar em zero sem tentar algo ---
  bot.on('health', () => {
    if (bot.health <= 6 && bot.food < 20) {
      bot.autoEat.eat().catch(() => {});
    }
  });

  bot.on('death', () => {
    state.paused = true;
    bot.chat('[Ley] eu morri :( vou respawnar e esperar novo comando');
  });
}

function fleeFrom(bot, threat) {
  const away = bot.entity.position.minus(threat.position).normalize().scaled(6);
  const target = bot.entity.position.plus(away);
  try {
    bot.pathfinder.setGoal(
      new (require('mineflayer-pathfinder').goals.GoalNear)(target.x, target.y, target.z, 1)
    );
  } catch (_) {
    // se não tiver pathfinding ativo nesse momento, ignora silenciosamente
  }
}

// Coloca uma tocha no chão perto do bot se estiver escuro (evita spawn de mob
// enquanto ele minera/constrói). Chamado periodicamente pelas outras tasks.
async function placeTorchIfDark(bot) {
  try {
    const lightLevel = bot.blockAt(bot.entity.position)?.light ?? 15;
    if (lightLevel > 7) return;
    const torch = bot.inventory.items().find((i) => i.name === 'torch');
    if (!torch) return;
    const refBlock = bot.blockAt(bot.entity.position.offset(0, -1, 0));
    if (!refBlock || refBlock.name === 'air') return;
    await bot.equip(torch, 'hand');
    await bot.placeBlock(refBlock, new Vec3(0, 1, 0));
  } catch (_) {
    // sem espaço/bloco válido pra tocha, tudo bem, tenta de novo depois
  }
}

module.exports = { setupSurvival, placeTorchIfDark, HOSTILE_MOBS };
