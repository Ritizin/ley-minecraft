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
  // Prioriza ameaças mais perigosas (creeper explode, esqueleto acerta à
  // distância) em vez de simplesmente atacar o mob mais próximo, e trata o
  // creeper de um jeito diferente: nunca fica encostado nele.
  const DANGER_PRIORITY = { creeper: 3, skeleton: 2, stray: 2, witch: 1 };
  let lastWarn = 0;
  let lastEquipCheck = 0;

  bot.on('physicTick', () => {
    if (state.paused) return;

    equipShieldIfIdle(bot, lastEquipCheck) && (lastEquipCheck = Date.now());

    const health = bot.health ?? 20;
    const hostiles = Object.values(bot.entities).filter(
      (e) => e.type === 'mob' && HOSTILE_MOBS.has(e.name) && e.position.distanceTo(bot.entity.position) < 10
    );
    if (!hostiles.length) return;

    // ordena por perigo (creeper/esqueleto primeiro) e depois por distância
    hostiles.sort((a, b) => {
      const pa = DANGER_PRIORITY[a.name] || 0;
      const pb = DANGER_PRIORITY[b.name] || 0;
      if (pa !== pb) return pb - pa;
      return a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position);
    });
    const threat = hostiles[0];
    const dist = threat.position.distanceTo(bot.entity.position);

    if (health <= 8) {
      // saúde baixa: prioriza fugir em vez de lutar, mesmo de creeper/esqueleto
      fleeFrom(bot, threat);
      if (Date.now() - lastWarn > 5000) {
        bot.chat('[Ley] tô com pouca vida, fugindo ao invés de lutar');
        lastWarn = Date.now();
      }
      return;
    }

    if (threat.name === 'creeper' && dist < 3.2) {
      // creeper grudado é explosão na cara — recua um passo em vez de golpear
      // de perto, e só volta a bater quando ele reabrir distância segura
      fleeFrom(bot, threat, 4);
      if (Date.now() - lastWarn > 4000) {
        bot.chat('[Ley] creeper perto demais, recuando pra não tomar explosão');
        lastWarn = Date.now();
      }
      return;
    }

    if (bot.pvp.target === threat) return; // já engajando esse mesmo alvo

    bot.pvp.attack(threat);
    if (Date.now() - lastWarn > 5000) {
      const aviso = threat.name === 'creeper' ? 'creeper por perto, cuidado, vou bater e recuar'
        : threat.name === 'skeleton' || threat.name === 'stray' ? `${threat.name} atirando, indo pra cima pra fechar distância`
        : `opa, ${threat.name} vindo pra cima, vou revidar`;
      bot.chat(`[Ley] ${aviso}`);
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

function fleeFrom(bot, threat, distance = 6) {
  const away = bot.entity.position.minus(threat.position).normalize().scaled(distance);
  const target = bot.entity.position.plus(away);
  try {
    bot.pathfinder.setGoal(
      new (require('mineflayer-pathfinder').goals.GoalNear)(target.x, target.y, target.z, 1)
    );
  } catch (_) {
    // se não tiver pathfinding ativo nesse momento, ignora silenciosamente
  }
}

// Se tiver escudo no inventário e não estiver com nada mais urgente na mão
// (lutando já usa a espada), equipa no offhand — proteção passiva contra
// flechas de esqueleto e explosão de creeper. Roda no máximo 1x/2s.
function equipShieldIfIdle(bot, lastCheck) {
  if (Date.now() - lastCheck < 2000) return false;
  try {
    const shield = bot.inventory.items().find((i) => i.name === 'shield');
    const offhandEmpty = !bot.inventory.slots[45]; // slot 45 = offhand
    if (shield && offhandEmpty) {
      bot.equip(shield, 'off-hand').catch(() => {});
    }
  } catch (_) {}
  return true;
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
