import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import {
  ActivityType,
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  Options,
} from 'discord.js';
import { AudioRegistry } from './audio.js';
import { handleInteraction, UserError } from './commands.js';
import { config } from './config.js';
import { log } from './logger.js';
import { Store } from './store.js';

if (!config.token) {
  log.error('DISCORD_TOKEN mancante. Copia .env.example in .env e inserisci il token del bot.');
  process.exit(1);
}

await mkdir(config.dataDir, { recursive: true });

const store = new Store(path.join(config.dataDir, 'db.json'));
await store.load();

let client;
client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  // Cache ridotte al minimo: il bot ha bisogno solo di server, canali e stati vocali.
  makeCache: Options.cacheWithLimits({
    ...Options.DefaultMakeCacheSettings,
    MessageManager: 0,
    PresenceManager: 0,
    ReactionManager: 0,
    ReactionUserManager: 0,
    GuildStickerManager: 0,
    GuildScheduledEventManager: 0,
    GuildInviteManager: 0,
    GuildBanManager: 0,
    GuildMemberManager: {
      maxSize: 25,
      keepOverLimit: (member) => member.id === client?.user?.id,
    },
    UserManager: 50,
  }),
});

const registry = new AudioRegistry({
  leaveDelayMs: config.leaveDelayMs,
  soundboardWaitMs: config.soundboardWaitMs,
});

client.once(Events.ClientReady, (readyClient) => {
  log.info(`Connesso come ${readyClient.user.tag} (${readyClient.guilds.cache.size} server).`);
  readyClient.user.setPresence({
    activities: [{ name: '/sound set', type: ActivityType.Listening }],
    status: 'online',
  });
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isAutocomplete() && !interaction.isChatInputCommand()) return;

  try {
    await handleInteraction(interaction, { store, registry });
  } catch (error) {
    if (error instanceof UserError) {
      if (interaction.isAutocomplete()) {
        if (!interaction.responded) await interaction.respond([]).catch(() => {});
        return;
      }

      const payload = { content: `⚠️ ${error.message}`, flags: MessageFlags.Ephemeral };
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(payload).catch(() => {});
      } else {
        await interaction.reply(payload).catch(() => {});
      }
      return;
    }

    log.error('Errore durante la gestione di un’interazione:', error);

    if (interaction.isAutocomplete()) {
      if (!interaction.responded) await interaction.respond([]).catch(() => {});
      return;
    }

    const payload = {
      content: '⚠️ Si è verificato un errore imprevisto. Riprova tra poco.',
      flags: MessageFlags.Ephemeral,
    };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(payload).catch(() => {});
    } else {
      await interaction.reply(payload).catch(() => {});
    }
  }
});

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  try {
    if (!newState.channelId || !newState.channel) return;
    if (newState.channel.type !== ChannelType.GuildVoice) return;
    if (!newState.guild) return;
    if (newState.channelId === newState.guild.afkChannelId) return;

    const isJoin = !oldState.channelId;
    const isMove = oldState.channelId !== null && oldState.channelId !== newState.channelId;
    if (!isJoin && !(isMove && config.playOnMove)) return;

    if (newState.member?.user.bot || newState.id === client.user?.id) return;

    const entry = store.getUser(newState.guild.id, newState.id);
    if (!entry?.soundId) return;

    registry.get(newState.guild).enqueue({
      soundId: entry.soundId,
      soundName: entry.soundName ?? entry.soundId,
      sourceGuildId: entry.sourceGuildId ?? newState.guild.id,
      channelId: newState.channelId,
      channelName: newState.channel.name,
      userId: newState.id,
    });
  } catch (error) {
    log.error('Errore durante la gestione dell’ingresso in vocale:', error);
  }
});

client.on(Events.GuildDelete, (guild) => {
  registry.remove(guild.id);
});

client.on(Events.Error, (error) => {
  log.error('Errore del client Discord:', error);
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info(`Ricevuto ${signal}: chiusura in corso…`);
  registry.shutdown();
  await client.destroy();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await client.login(config.token);
} catch (error) {
  log.error('Login non riuscito. Controlla il token e la connessione a Discord.');
  log.error(error);
  process.exit(1);
}
