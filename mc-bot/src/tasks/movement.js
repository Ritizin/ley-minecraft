const { goals } = require('mineflayer-pathfinder');
const Vec3 = require('vec3');

async function goToCoords(bot, state, x, y, z) {
  bot.chat(`[Ley] indo pra ${x}, ${y}, ${z}`);
  try {
    await bot.pathfinder.goto(new goals.GoalBlock(x, y, z));
    bot.chat('[Ley] cheguei');
  } catch (err) {
    bot.chat(`[Ley] não consegui chegar lá: ${err.message}`);
  }
}

// Cava um túnel 1x2 na direção que o bot está olhando
async function digTunnel(bot, state, length = 10) {
  const yaw = bot.entity.yaw;
  const dx = Math.round(-Math.sin(yaw));
  const dz = Math.round(Math.cos(yaw));

  bot.chat(`[Ley] cavando túnel de ${length} blocos`);
  let pos = bot.entity.position.floored();

  for (let i = 0; i < length; i++) {
    if (state.paused) return;
    pos = pos.offset(dx, 0, dz);
    for (const yOff of [0, 1]) {
      const block = bot.blockAt(pos.offset(0, yOff, 0));
      if (block && block.name !== 'air' && block.diggable) {
        try {
          await bot.dig(block);
        } catch (_) {}
      }
    }
    try {
      await bot.pathfinder.goto(new goals.GoalBlock(pos.x, pos.y, pos.z));
    } catch (_) {
      break;
    }
  }
  bot.chat('[Ley] túnel pronto (ou parei numa parte que não consegui passar)');
}

// Constrói uma ponte à frente enquanto anda (útil pra atravessar vazios/lava)
async function buildBridge(bot, state, length = 10) {
  const buildingBlock = bot.inventory.items().find((i) => ['cobblestone', 'stone', 'dirt', 'oak_planks'].includes(i.name));
  if (!buildingBlock) {
    bot.chat('[Ley] não tenho bloco sólido pra fazer ponte');
    return;
  }

  const yaw = bot.entity.yaw;
  const dx = Math.round(-Math.sin(yaw));
  const dz = Math.round(Math.cos(yaw));

  bot.chat(`[Ley] construindo ponte de ${length} blocos`);
  await bot.equip(buildingBlock, 'hand');

  let pos = bot.entity.position.floored();
  for (let i = 0; i < length; i++) {
    if (state.paused) return;
    pos = pos.offset(dx, 0, dz);
    const below = bot.blockAt(pos.offset(0, -1, 0));
    if (below && below.name === 'air') {
      const refBlock = bot.blockAt(pos.offset(-dx, -1, -dz));
      try {
        if (refBlock && refBlock.name !== 'air') {
          await bot.placeBlock(refBlock, new Vec3(dx, 0, dz));
        }
      } catch (_) {}
    }
    try {
      await bot.pathfinder.goto(new goals.GoalNear(pos.x, pos.y, pos.z, 1));
    } catch (_) {
      break;
    }
  }
  bot.chat('[Ley] ponte pronta');
}

function setHome(bot, state) {
  state.home = bot.entity.position.clone();
  bot.chat(`[Ley] marquei aqui como minha casa (${Math.floor(state.home.x)}, ${Math.floor(state.home.y)}, ${Math.floor(state.home.z)})`);
}

async function goHome(bot, state) {
  if (!state.home) {
    bot.chat('[Ley] ainda não marquei nenhuma casa. Manda !marcar-casa primeiro');
    return;
  }
  const h = state.home;
  bot.chat('[Ley] voltando pra casa');
  try {
    await bot.pathfinder.goto(new goals.GoalNear(h.x, h.y, h.z, 2));
  } catch (err) {
    bot.chat(`[Ley] não consegui voltar: ${err.message}`);
  }
}

// Anda aleatoriamente por perto, explorando (útil pra descobrir área/recursos)
async function explore(bot, state, radius = 40) {
  bot.chat('[Ley] explorando a área...');
  for (let i = 0; i < 6; i++) {
    if (state.paused) return;
    const base = bot.entity.position;
    const angle = Math.random() * Math.PI * 2;
    const dist = 10 + Math.random() * radius;
    const target = base.offset(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
    try {
      await bot.pathfinder.goto(new goals.GoalNear(target.x, target.y, target.z, 3));
    } catch (_) {
      continue;
    }
  }
  bot.chat('[Ley] terminei de explorar por aqui');
}

// Modo guarda: fica num raio pequeno da posição atual (ou de casa) atacando qualquer hostil
async function guard(bot, state) {
  state.guarding = true;
  const center = state.home || bot.entity.position.clone();
  bot.chat('[Ley] modo guarda ativado, vou proteger essa área');

  const { HOSTILE_MOBS } = require('./survival');
  const interval = setInterval(() => {
    if (!state.guarding || state.paused) {
      clearInterval(interval);
      return;
    }
    const hostile = bot.nearestEntity((e) => e.type === 'mob' && HOSTILE_MOBS.has(e.name) && e.position.distanceTo(center) < 16);
    if (hostile) {
      bot.pvp.attack(hostile);
    } else if (bot.entity.position.distanceTo(center) > 10) {
      bot.pathfinder.setGoal(new goals.GoalNear(center.x, center.y, center.z, 2));
    }
  }, 1500);
}

function stopGuard(bot, state) {
  state.guarding = false;
}

module.exports = { goToCoords, digTunnel, buildBridge, setHome, goHome, explore, guard, stopGuard };
