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
  //
  // A API do 'mineflayer-auto-eat' mudou entre versões: na 3.x é
  // bot.autoEat.enable() + bot.autoEat.options + evento 'autoeat_started' no
  // bot; na 5.x é bot.autoEat.enableAuto() + bot.autoEat.setOpts() + evento
  // 'eatStart' no próprio bot.autoEat. Detectamos qual API existe em vez de
  // presumir uma versão fixa.
  const bannedFood = ['rotten_flesh', 'spider_eye', 'poisonous_potato', 'pufferfish'];

  if (typeof bot.autoEat.enable === 'function') {
    // API antiga (3.x)
    bot.autoEat.options = {
      priority: 'foodPoints',
      startAt: 16, // começa a comer antes de ficar crítico
      bannedFood,
    };
    bot.autoEat.enable();
    bot.on('autoeat_started', () => {
      bot.chat('[Ley] tô com fome, vou comer rapidinho');
    });
  } else if (typeof bot.autoEat.enableAuto === 'function') {
    // API nova (5.x)
    bot.autoEat.setOpts({
      priority: 'foodPoints',
      minHunger: 16, // equivalente ao antigo "startAt"
      bannedFood,
    });
    bot.autoEat.enableAuto();
    bot.autoEat.on('eatStart', () => {
      bot.chat('[Ley] tô com fome, vou comer rapidinho');
    });
  } else {
    bot.chat('[Ley] aviso: não reconheci a API do auto-eat instalado, comer automático pode não funcionar');
  }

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

    // saúde ok: revida e avisa
    bot.pvp.attack(nearestHostile);
    if (Date.now() - lastWarn > 5000) {
      bot.chat(`[Ley] opa, ${nearestHostile.name} vindo pra cima, vou revidar`);
      lastWarn = Date.now();
    }
  });

  // --- Nunca deixa a saúde chegar em zero sem tentar algo ---
  bot.on('health', () => {
    if (bot.health <= 6 && bot.food < 20) {
      try {
        const result = bot.autoEat.eat();
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch (_) {
        // versão do plugin não suporta chamada manual assim, ignora
      }
    }
  });

  bot.on('death', () => {
    state.paused = true;
    bot.chat('[Ley] eu morri :( já vou voltar');
    // Alguns servidores esperam o cliente confirmar o respawn — sem isso o bot
    // fica preso na tela de morte esperando alguém apertar "Respawn".
    setTimeout(() => {
      try { bot.respawn(); } catch (_) {}
    }, 1000);
  });

  // Esse listener só vai disparar em respawns DEPOIS da morte, já que o
  // primeiro 'spawn' do jogo acontece antes do setupSurvival ser chamado
  // (veja index.js) — por isso não precisa de nenhuma flag extra aqui.
  bot.on('spawn', () => {
    state.paused = false;

    if (state.followTarget) {
      const target = bot.players[state.followTarget]?.entity;
      if (target) {
        state.currentTask = 'following';
        const { goals } = require('mineflayer-pathfinder');
        bot.pathfinder.setGoal(new goals.GoalFollow(target, 2), true);
        bot.chat(`[Ley] voltei! continuando a te seguir, ${state.followTarget}`);
        return;
      }
    }
    bot.chat('[Ley] voltei! manda um comando ou eu vou ficar catando material sozinho');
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
