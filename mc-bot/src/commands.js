const { goals } = require('mineflayer-pathfinder');
const { mineLoop, ALL_ORES, DIAMOND_ORES } = require('./tasks/mining');
const { buildHouse } = require('./tasks/building');
const { casaGrande, casaBase } = require('./utils/blueprints');
const { plant, harvest, hunt } = require('./tasks/farming');
const { fish } = require('./tasks/fishing');
const { craftItem, smelt } = require('./tasks/crafting');
const { depositToChest, pickupNearby } = require('./tasks/storage');
const { goToCoords, digTunnel, buildBridge, setHome, goHome, explore, guard, stopGuard } = require('./tasks/movement');
const { giveItem, dropItem, equipItem, sleep } = require('./tasks/social');
const { gatherItem } = require('./tasks/gathering');
const { parseIntent } = require('./utils/nlp');

function setupCommands(bot, state, config) {
  bot.on('chat', (username, message) => {
    if (username === bot.username) return;
    handleMessage(bot, state, config, username, message.trim()).catch((err) => {
      bot.chat(`[Ley] deu erro inesperado: ${err.message}`);
    });
  });
}

function isOwner(config, username) {
  if (!config.owners.length) return true; // se ninguém configurado, libera geral (modo teste)
  return config.owners.includes(username.toLowerCase());
}

async function handleMessage(bot, state, config, username, message) {
  if (!isOwner(config, username)) {
    // só reage a mensagens que claramente pareciam comando (com "!" ou pelo
    // reconhecimento de linguagem natural), pra não ficar respondendo toda
    // conversa alheia no chat
    if (message.startsWith('!') || parseIntent(message)) {
      bot.chat(`[Ley] foi mal ${username}, só meu dono pode me mandar`);
    }
    return;
  }

  let cmdLower;
  let args;

  if (message.startsWith('!')) {
    const [cmd, ...rest] = message.slice(1).split(/\s+/);
    if (!cmd) return;
    cmdLower = cmd.toLowerCase();
    args = rest;
  } else {
    // sem "!": tenta entender por linguagem natural (com tolerância a erro de
    // digitação e gíria — ver utils/nlp.js). Se não reconhecer nada com
    // confiança, ignora a mensagem (é só conversa normal no chat do jogo).
    const intent = parseIntent(message);
    if (!intent) return;
    cmdLower = intent.cmd;
    args = intent.args;
  }

  await runCommand(bot, state, config, username, cmdLower, args);
}

async function runCommand(bot, state, config, username, cmdLower, args) {
  // comandos que sempre funcionam, mesmo pausado
  if (cmdLower === 'parar') {
    state.paused = true;
    state.currentTask = null;
    state.followTarget = null;
    stopGuard(bot, state);
    try { bot.pathfinder.setGoal(null); } catch (_) {}
    try { bot.pvp.stop(); } catch (_) {}
    try { bot.collectBlock.cancelTask(); } catch (_) {}
    bot.chat('[Ley] parei tudo, esperando novo comando');
    return;
  }

  if (cmdLower === 'ajuda' || cmdLower === 'comandos') {
    sendHelp(bot);
    return;
  }

  // qualquer outro comando "acorda" o bot
  state.paused = false;

  // comandos que tomam conta do movimento por conta própria — cancelam o
  // "seguir" antigo pra não ficar puxando o bot pra dois lados ao mesmo tempo
  const EXCLUSIVE_MOVEMENT = ['ir', 'vem', 'explorar', 'minerar', 'minerar-diamante', 'cavar', 'ponte', 'casa-grande', 'casa-base', 'guarda', 'defender'];
  if (EXCLUSIVE_MOVEMENT.includes(cmdLower)) {
    state.followTarget = null;
  }

  switch (cmdLower) {
    // --- movimento básico ---
    case 'seguir': {
      const target = bot.players[username]?.entity;
      if (!target) return bot.chat('[Ley] não tô te vendo, chega perto de mim');
      state.currentTask = 'following';
      state.followTarget = username;
      bot.pathfinder.setGoal(new goals.GoalFollow(target, 2), true);
      bot.chat(`[Ley] beleza ${username}, tô te seguindo`);
      break;
    }

    case 'vem': {
      const target = bot.players[username]?.entity;
      if (!target) return bot.chat('[Ley] não tô te vendo');
      bot.pathfinder.setGoal(new goals.GoalNear(target.position.x, target.position.y, target.position.z, 1));
      bot.chat('[Ley] indo até você');
      break;
    }

    case 'ir': {
      const [x, y, z] = args.map(Number);
      if ([x, y, z].some(Number.isNaN)) return bot.chat('[Ley] uso: !ir <x> <y> <z>');
      goToCoords(bot, state, x, y, z);
      break;
    }

    case 'explorar':
      state.currentTask = 'exploring';
      explore(bot, state, Number(args[0]) || 40);
      break;

    // --- mineração e recursos ---
    case 'minerar':
      state.currentTask = 'mining';
      bot.chat('[Ley] partiu minerar tudo que achar de minério');
      mineLoop(bot, state, ALL_ORES);
      break;

    case 'minerar-diamante':
      state.currentTask = 'mining';
      bot.chat('[Ley] procurando diamante...');
      mineLoop(bot, state, DIAMOND_ORES);
      break;

    case 'cavar':
      state.currentTask = 'digging';
      digTunnel(bot, state, Number(args[0]) || 10);
      break;

    case 'ponte':
      state.currentTask = 'bridging';
      buildBridge(bot, state, Number(args[0]) || 10);
      break;

    // --- construção ---
    case 'casa-grande':
      state.currentTask = 'building';
      buildHouse(bot, state, casaGrande());
      break;

    case 'casa-base':
      state.currentTask = 'building';
      buildHouse(bot, state, casaBase());
      break;

    // --- comida e agricultura ---
    case 'plantar':
      plant(bot, state);
      break;

    case 'colher':
      harvest(bot, state);
      break;

    case 'cacar':
    case 'caçar':
      hunt(bot, state);
      break;

    case 'pescar':
      fish(bot, state, Number(args[0]) || 5);
      break;

    // --- crafting ---
    case 'craftar': {
      const [itemName, qty] = args;
      if (!itemName) return bot.chat('[Ley] uso: !craftar <item> <quantidade opcional>');
      craftItem(bot, state, itemName, Number(qty) || 1);
      break;
    }

    case 'fundir': {
      const [itemName, qty] = args;
      if (!itemName) return bot.chat('[Ley] uso: !fundir <item> <quantidade opcional>');
      smelt(bot, state, itemName, Number(qty) || 1);
      break;
    }

    // --- inventário e itens ---
    case 'guardar':
    case 'depositar':
      depositToChest(bot, state);
      break;

    case 'pegar':
      pickupNearby(bot, state);
      break;

    case 'equipar': {
      const itemName = args.join('_');
      if (!itemName) return bot.chat('[Ley] uso: !equipar <item>');
      equipItem(bot, state, itemName);
      break;
    }

    case 'dropar': {
      const [itemName, qty] = args;
      if (!itemName) return bot.chat('[Ley] uso: !dropar <item> <quantidade opcional>');
      dropItem(bot, state, itemName, Number(qty) || 1);
      break;
    }

    case 'dar': {
      const [itemName, qty] = args;
      if (!itemName) return bot.chat('[Ley] uso: !dar <item> <quantidade opcional>');
      giveItem(bot, state, username, itemName, Number(qty) || 1);
      break;
    }

    // --- casa/base marcada ---
    case 'marcar-casa':
      setHome(bot, state);
      break;

    case 'ir-para-casa':
      goHome(bot, state);
      break;

    // --- combate e proteção ---
    case 'ataca': {
      const nearest = bot.nearestEntity((e) => e.type === 'mob' || e.type === 'hostile');
      if (!nearest) return bot.chat('[Ley] não vejo nada pra atacar por perto');
      bot.pvp.attack(nearest);
      bot.chat('[Ley] partiu pra cima!');
      break;
    }

    case 'guarda':
    case 'defender':
      state.currentTask = 'guarding';
      guard(bot, state);
      break;

    case 'dormir':
      sleep(bot, state);
      break;

    // --- info ---
    case 'status': {
      const h = bot.health?.toFixed(1);
      const f = bot.food;
      bot.chat(`[Ley] vida: ${h}/20 | fome: ${f}/20 | tarefa: ${state.currentTask || 'parado'}${state.home ? ' | casa marcada' : ''}`);
      bot.chat(`[Ley] inventário: ${summarizeInventory(bot) || '(vazio)'}`);
      break;
    }

    // --- coleta genérica de material (usado pelo reconhecimento de
    // linguagem natural: "traz madeira", "pega umas pedras" etc., e também
    // disponível como comando explícito) ---
    case 'coletar': {
      const [itemKey, qty] = args;
      if (!itemKey) return bot.chat('[Ley] uso: !coletar <madeira|pedra|carvao|tocha> <quantidade opcional>');
      state.currentTask = 'gathering';
      gatherItem(bot, state, itemKey, Number(qty) || 64).finally(() => {
        if (state.currentTask === 'gathering') state.currentTask = null;
      });
      break;
    }

    default:
      bot.chat(`[Ley] não conheço "${cmdLower}". Manda !ajuda pra ver a lista completa`);
  }
}

function summarizeInventory(bot) {
  const items = bot.inventory.items();
  const grouped = {};
  for (const item of items) {
    grouped[item.name] = (grouped[item.name] || 0) + item.count;
  }
  return Object.entries(grouped)
    .map(([name, count]) => `${count}x ${name}`)
    .join(', ');
}

function sendHelp(bot) {
  const groups = [
    'Movimento: !seguir, !vem, !ir <x> <y> <z>, !explorar, !marcar-casa, !ir-para-casa',
    'Recursos: !minerar, !minerar-diamante, !cavar <dist>, !ponte <dist>, !coletar <madeira|pedra|carvao|tocha> <qtd>',
    'Construção: !casa-grande, !casa-base (já vem com cama, bancada, fornalha, baú e tochas)',
    'Comida: !plantar, !colher, !cacar, !pescar',
    'Crafting: !craftar <item> <qtd>, !fundir <item> <qtd>',
    'Itens: !guardar, !pegar, !equipar <item>, !dropar <item> <qtd>, !dar <item> <qtd>',
    'Combate: !ataca, !guarda, !defender',
    'Outros: !dormir, !status, !parar',
    'Pode falar sem "!" também, tipo "ley faz uma casa" ou "traz uns 2 stacks de madeira" — entendo mesmo com erro de digitação',
  ];
  for (const line of groups) bot.chat(`[Ley] ${line}`);
}

module.exports = { setupCommands };
