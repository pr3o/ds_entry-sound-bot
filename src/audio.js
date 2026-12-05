import {
  VoiceConnectionStatus,
  entersState,
  joinVoiceChannel,
} from '@discordjs/voice';
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { log } from './logger.js';

const CONNECTION_TIMEOUT_MS = 20_000;

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

class GuildSoundSession {
  constructor(guild, { leaveDelayMs, soundboardWaitMs }) {
    this.guild = guild;
    this.leaveDelayMs = leaveDelayMs;
    this.soundboardWaitMs = soundboardWaitMs;
    this.connection = null;
    this.channelId = null;
    this.queue = [];
    this.processing = false;
    this.destroyed = false;
    this.leaveTimer = null;
  }

  enqueue(item) {
    if (this.destroyed) return;
    this.#cancelLeave();
    this.queue.push(item);
    void this.#processQueue();
  }

  destroy() {
    this.destroyed = true;
    this.queue.length = 0;
    this.#destroyConnection();
  }

  async #processQueue() {
    if (this.processing || this.destroyed) return;
    this.processing = true;

    try {
      while (this.queue.length > 0 && !this.destroyed) {
        const item = this.queue.shift();
        try {
          await this.#play(item);
        } catch (error) {
          log.error(
            `[${this.guild.name}] Impossibile riprodurre il suono di <@${item.userId}>:`,
            error,
          );
        }
      }
    } finally {
      this.processing = false;
      this.#scheduleLeave();
    }
  }

  async #play(item) {
    if (this.destroyed) return;

    const channel = await this.#resolveChannel(item.channelId);
    await this.#connect(channel);

    const me = this.guild.members.me;
    const permissions = me ? channel.permissionsFor(me) : null;
    const missingPermissions = [];
    if (permissions && !permissions.has(PermissionFlagsBits.Speak)) missingPermissions.push('Parla');
    if (permissions && !permissions.has(PermissionFlagsBits.UseSoundboard)) {
      missingPermissions.push('Usa soundboard');
    }
    if (missingPermissions.length > 0) {
      throw new Error(`Al bot mancano questi permessi nel canale: ${missingPermissions.join(', ')}.`);
    }

    const voiceState = me?.voice;
    if (voiceState?.deaf || voiceState?.selfDeaf || voiceState?.mute || voiceState?.suppress) {
      throw new Error('Il bot risulta assordato o mutato: non può usare la soundboard.');
    }

    log.info(
      `[${this.guild.name}] Riproduco "${item.soundName}" per <@${item.userId}> in #${channel.name}`,
    );

    await channel.sendSoundboardSound({
      soundId: item.soundId,
      // source_guild_id serve solo per i suoni provenienti da un altro server.
      guildId: item.sourceGuildId && item.sourceGuildId !== this.guild.id ? item.sourceGuildId : undefined,
    });

    // La soundboard non espone la durata: la massima è ~5,2 s.
    // Restiamo connessi abbastanza da lasciar finire il suono.
    await delay(this.soundboardWaitMs);
  }

  async #resolveChannel(channelId) {
    let channel = this.guild.channels.cache.get(channelId);
    if (!channel) channel = await this.guild.channels.fetch(channelId).catch(() => null);
    if (!channel || channel.type !== ChannelType.GuildVoice) {
      throw new Error('Canale vocale non disponibile.');
    }
    return channel;
  }

  async #connect(channel) {
    if (this.destroyed) throw new Error('Sessione audio terminata.');

    const me = this.guild.members.me;
    const actualChannelId = me?.voice?.channelId ?? null;
    const alreadyConnected =
      this.connection &&
      this.connection.state.status !== VoiceConnectionStatus.Destroyed &&
      (actualChannelId ? actualChannelId === channel.id : this.channelId === channel.id);

    if (alreadyConnected) {
      if (this.connection.state.status !== VoiceConnectionStatus.Ready) {
        await entersState(this.connection, VoiceConnectionStatus.Ready, CONNECTION_TIMEOUT_MS);
      }
      return;
    }

    this.#destroyConnection();

    const connection = joinVoiceChannel({
      channelId: channel.id,
      guildId: this.guild.id,
      adapterCreator: this.guild.voiceAdapterCreator,
      // La soundboard richiede uno stato vocale non assordato e non mutato.
      selfDeaf: false,
      selfMute: false,
    });

    this.connection = connection;
    this.channelId = channel.id;

    connection.on('error', (error) => {
      log.error(`[${this.guild.name}] Errore della connessione vocale:`, error);
    });

    connection.on(VoiceConnectionStatus.Disconnected, () => {
      void this.#handleDisconnect(connection);
    });

    try {
      await entersState(connection, VoiceConnectionStatus.Ready, CONNECTION_TIMEOUT_MS);
    } catch (error) {
      if (this.connection === connection) this.#destroyConnection();
      throw error;
    }

    // Lascia a Discord il tempo di registrare lo stato vocale prima di usare la soundboard.
    await delay(250);
  }

  async #handleDisconnect(connection) {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
      ]);
    } catch {
      if (this.connection === connection) this.#destroyConnection();
    }
  }

  #destroyConnection() {
    this.#cancelLeave();

    if (this.connection) {
      try {
        this.connection.destroy();
      } catch {
        // ignora
      }
    }

    this.connection = null;
    this.channelId = null;
  }

  #cancelLeave() {
    if (this.leaveTimer) {
      clearTimeout(this.leaveTimer);
      this.leaveTimer = null;
    }
  }

  #scheduleLeave() {
    if (this.destroyed) return;
    if (this.queue.length > 0 || this.processing) return;

    this.#cancelLeave();
    this.leaveTimer = setTimeout(() => {
      this.leaveTimer = null;
      if (this.processing || this.queue.length > 0 || this.destroyed) return;
      log.info(`[${this.guild.name}] Coda terminata, esco dal canale vocale.`);
      this.#destroyConnection();
    }, this.leaveDelayMs);
  }
}

export class AudioRegistry {
  constructor({ leaveDelayMs = 1500, soundboardWaitMs = 5500 } = {}) {
    this.leaveDelayMs = leaveDelayMs;
    this.soundboardWaitMs = soundboardWaitMs;
    this.sessions = new Map();
  }

  get(guild) {
    let session = this.sessions.get(guild.id);
    if (!session) {
      session = new GuildSoundSession(guild, {
        leaveDelayMs: this.leaveDelayMs,
        soundboardWaitMs: this.soundboardWaitMs,
      });
      this.sessions.set(guild.id, session);
    }
    return session;
  }

  remove(guildId) {
    const session = this.sessions.get(guildId);
    if (!session) return;
    session.destroy();
    this.sessions.delete(guildId);
  }

  shutdown() {
    for (const session of this.sessions.values()) session.destroy();
    this.sessions.clear();
  }
}
