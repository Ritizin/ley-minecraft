const { gatherItem, LOG_BLOCKS } = require('./gathering');
const { craftItem } = require('./crafting');

// Tarefas que ocupam o bot de verdade — enquanto uma delas estiver rolando,
// o autopilot não mexe em nada pra não atrapalhar.
const BUSY_TASKS = new Set(['mining', 'building', 'digging', 'bridging', 'exploring', 'guarding']);

const TICK_MS = 6000;

// Liga o "piloto automático": a cada TICK_MS, se o bot não estiver pausado
// nem numa tarefa exclusiva nem lutando, ele tenta ir avançando sozinho —
// juntando madeira e fazendo ferramentas básicas. Funciona junto com !seguir,
// então ele vai te seguindo E indo trabalhando no que falta.
function startAutopilot(bot, state) {
  setInterval(() => {
    tick(bot, state).catch(() => {});
  }, TICK_MS);
}

async function tick(bot, state) {
  if (state.paused) return;
  if (state.autopilotBusy) return; // já tem um passo rodando, não empilha
  if (BUSY_TASKS.has(state.currentTask)) return;
  if (bot.pvp && bot.pvp.target) return; // lutando tem prioridade
  if (bot.autoEat && bot.autoEat.isEating) return;

  state.autopilotBusy = true;
  try {
    await step(bot, state);
  } finally {
    state.autopilotBusy = false;
    resumeFollowIfNeeded(bot, state);
  }
}

function has(bot, name) {
  return bot.inventory.items().some((i) => i.name === name);
}

function countLogs(bot) {
  return bot.inventory.items().filter((i) => LOG_BLOCKS.includes(i.name)).reduce((a, i) => a + i.count, 0);
}

function countPlanks(bot) {
  return bot.inventory.items().filter((i) => i.name.endsWith('_planks')).reduce((a, i) => a + i.count, 0);
}

async function step(bot, state) {
  const hasPickaxe = has(bot, 'wooden_pickaxe') || has(bot, 'stone_pickaxe') || has(bot, 'iron_pickaxe') || has(bot, 'diamond_pickaxe');
  const hasAxe = has(bot, 'wooden_axe') || has(bot, 'stone_axe') || has(bot, 'iron_axe') || has(bot, 'diamond_axe');
  const hasSword = has(bot, 'wooden_sword') || has(bot, 'stone_sword') || has(bot, 'iron_sword') || has(bot, 'diamond_sword');

  // 1. Sem ferramentas nenhuma ainda: prioridade é ter madeira suficiente.
  if ((!hasPickaxe || !hasAxe) && countLogs(bot) < 2 && countPlanks(bot) < 5) {
    bot.chat('[Ley] tô sem ferramenta, vou catar um pouco de madeira enquanto isso');
    await gatherItem(bot, state, 'oak_planks', 8);
    return;
  }

  // 2. Tem madeira/planks o suficiente mas falta mesa de trabalho ou ferramenta.
  if (!hasPickaxe || !hasAxe) {
    if (!bot.findBlock({ matching: (b) => b.name === 'crafting_table', maxDistance: 16 }) && !has(bot, 'crafting_table')) {
      await craftItem(bot, state, 'crafting_table', 1);
    }
    if (!hasAxe) {
      await craftItem(bot, state, 'wooden_axe', 1);
      return;
    }
    if (!hasPickaxe) {
      await craftItem(bot, state, 'wooden_pickaxe', 1);
      return;
    }
  }

  // 3. Tem picareta e machado mas nenhuma espada: faz uma pra emergência.
  if (!hasSword && countPlanks(bot) >= 3) {
    await craftItem(bot, state, 'wooden_sword', 1);
    return;
  }

  // Nada óbvio faltando agora — não faz nada nesse tick.
}

// Depois de juntar madeira/craftar, se a tarefa atual ainda for "seguir",
// o goal do pathfinder pode ter sido sobrescrito no meio do caminho — então
// reaplica o goal de follow pra não perder o dono de vista.
function resumeFollowIfNeeded(bot, state) {
  if (state.currentTask !== 'following' || !state.followTarget) return;
  const target = bot.players[state.followTarget]?.entity;
  if (!target) return;
  try {
    const { goals } = require('mineflayer-pathfinder');
    bot.pathfinder.setGoal(new goals.GoalFollow(target, 2), true);
  } catch (_) {}
}

module.exports = { startAutopilot };
