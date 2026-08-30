const mineflayer = require('mineflayer');
const { pathfinder, Movements } = require('mineflayer-pathfinder');
const collectblock = require('mineflayer-collectblock').plugin;
const toolPlugin = require('mineflayer-tool').plugin;

const { resolveHost, getConfig } = require('./config');
const { setupSurvival } = require('./tasks/survival');
const { startAutopilot } = require('./tasks/autopilot');
const { setupCommands } = require('./commands');

const RECONNECT_DELAY_MS = 10000;

async function start() {
  const config = getConfig();
  const { host, port, via } = await resolveHost();

  console.log(`[Ley] conectando em ${host}:${port} (via ${via}), versão=${config.version || 'auto'}...`);

  const bot = mineflayer.createBot({
    host,
    port,
    username: config.username,
    version: config.version,
    auth: config.auth,
  });

  const state = {
    paused: true,
    currentTask: null,
    stats: {},
  };

  bot.loadPlugin(pathfinder);
  bot.loadPlugin(collectblock);
  bot.loadPlugin(toolPlugin);

  bot.once('spawn', () => {
    const movements = new Movements(bot);
    movements.canDig = true;
    movements.allowParkour = true;
    bot.pathfinder.setMovements(movements);

    setupSurvival(bot, state);
    setupCommands(bot, state, config);
    startAutopilot(bot, state);

    state.paused = false;
    console.log('[Ley] bot conectado e pronto. Manda !ajuda no chat do jogo pra ver todos os comandos.');
    bot.chat('[Ley] cheguei! manda !ajuda pra ver tudo que eu sei fazer');
  });

  bot.on('kicked', (reason) => console.log('[Ley] fui kickado:', reason));
  bot.on('error', (err) => console.log('[Ley] erro de conexão:', err.message));

  bot.on('end', () => {
    console.log(`[Ley] conexão caiu, tentando reconectar em ${RECONNECT_DELAY_MS / 1000}s...`);
    setTimeout(start, RECONNECT_DELAY_MS);
  });
}

start().catch((err) => {
  console.error('[Ley] falha ao iniciar:', err);
  process.exit(1);
});
