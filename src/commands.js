import { ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { log } from './logger.js';

const SOUNDS_CACHE_TTL_MS = 30_000;
const soundsCache = new Map();

export class UserError extends Error {}

function resolveTarget(interaction) {
  const target = interaction.options.getUser('user');
  if (!target) return interaction.user;

  if (
    target.id !== interaction.user.id &&
    !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)
  ) {
    throw new UserError(
      'Solo chi ha il permesso **Gestisci server** può modificare il suono di un altro utente.',
    );
  }

  return target;
}

async function getGuildSounds(guild, { force = false } = {}) {
  const cached = soundsCache.get(guild.id);
  if (!force && cached && Date.now() - cached.at < SOUNDS_CACHE_TTL_MS) {
    return cached.sounds;
  }

  try {
    const sounds = await guild.soundboardSounds.fetch();
    soundsCache.set(guild.id, { at: Date.now(), sounds });
    return sounds;
  } catch (error) {
    log.error(`Impossibile recuperare la soundboard di ${guild.name}:`, error);
    if (cached) return cached.sounds;
    if (guild.soundboardSounds.cache.size > 0) return guild.soundboardSounds.cache;
    throw new UserError(
      'Non riesco a leggere la soundboard del server. Assicurati che il bot sia nel server e riprova.',
    );
  }
}

function findSound(sounds, query) {
  const byId = sounds.get(query);
  if (byId) return byId;

  const normalized = query.trim().toLowerCase();
  return [...sounds.values()].find((sound) => sound.name?.toLowerCase() === normalized) ?? null;
}

function soundLabel(sound) {
  return sound.available === false ? `⚠️ ${sound.name} (non disponibile)` : sound.name;
}

async function handleSet(interaction, store) {
  const query = interaction.options.getString('sound', true);
  const target = resolveTarget(interaction);
  const sounds = await getGuildSounds(interaction.guild, { force: true });
  const sound = findSound(sounds, query);

  if (!sound) {
    throw new UserError(
      `Il suono **${query}** non esiste nella soundboard del server. Usa \`/sound sounds\` per vedere quelli disponibili.`,
    );
  }
  if (sound.available === false) {
    throw new UserError(
      `Il suono **${sound.name}** non è al momento disponibile (potrebbe richiedere dei boost del server).`,
    );
  }

  await store.setUser(interaction.guildId, target.id, {
    soundId: sound.soundId,
    soundName: sound.name,
    sourceGuildId: sound.guildId ?? interaction.guildId,
    updatedAt: new Date().toISOString(),
  });

  await interaction.reply({
    content: `✅ Quando ${target} entra in vocale verrà riprodotto **${sound.name}**.`,
    flags: MessageFlags.Ephemeral,
  });
}

async function handleRemove(interaction, store) {
  const target = resolveTarget(interaction);
  const entry = store.getUser(interaction.guildId, target.id);

  if (!entry?.soundId) {
    throw new UserError(`${target} non ha nessun suono assegnato.`);
  }

  await store.removeUser(interaction.guildId, target.id);

  await interaction.reply({
    content: `🗑️ Suono rimosso a ${target}.`,
    flags: MessageFlags.Ephemeral,
  });
}

async function handleList(interaction, store) {
  const entries = store.listUsers(interaction.guildId).filter((entry) => entry.soundId);

  if (entries.length === 0) {
    await interaction.reply({
      content: 'Nessun suono assegnato in questo server. Usa `/sound set` per iniziarne uno.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const lines = entries
    .slice(0, 50)
    .map((entry) => `• <@${entry.userId}> → **${entry.soundName ?? entry.soundId}**`);

  let content = `**Suoni di ingresso** (${entries.length})\n${lines.join('\n')}`;
  if (entries.length > 50) content += `\n…e altri ${entries.length - 50}.`;
  if (content.length > 1900) content = `${content.slice(0, 1900)}…`;

  await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

async function handleSounds(interaction) {
  const sounds = await getGuildSounds(interaction.guild, { force: true });

  if (sounds.size === 0) {
    await interaction.reply({
      content:
        'La soundboard del server è vuota. Aggiungi dei suoni da **Impostazioni server → Soundboard** e riprova.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const lines = [...sounds.values()]
    .slice(0, 50)
    .map((sound) => `• **${soundLabel(sound)}**`);

  let content = `**Suoni della soundboard** (${sounds.size})\n${lines.join('\n')}`;
  if (sounds.size > 50) content += `\n…e altri ${sounds.size - 50}.`;
  if (content.length > 1900) content = `${content.slice(0, 1900)}…`;

  await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

async function handleTest(interaction, store, registry) {
  const target = interaction.options.getUser('user') ?? interaction.user;
  const entry = store.getUser(interaction.guildId, target.id);

  if (!entry?.soundId) {
    throw new UserError(`${target} non ha nessun suono assegnato.`);
  }

  const voiceChannel = interaction.member?.voice?.channel;
  if (!voiceChannel) {
    throw new UserError('Entra in un canale vocale per ascoltare l’anteprima.');
  }
  if (voiceChannel.type !== ChannelType.GuildVoice) {
    throw new UserError('L’anteprima funziona solo nei canali vocali normali.');
  }

  const permissions = voiceChannel.permissionsFor(interaction.guild.members.me);
  if (permissions) {
    const missing = [];
    if (!permissions.has(PermissionFlagsBits.Connect)) missing.push('Connetti');
    if (!permissions.has(PermissionFlagsBits.Speak)) missing.push('Parla');
    if (!permissions.has(PermissionFlagsBits.UseSoundboard)) missing.push('Usa soundboard');
    if (missing.length > 0) {
      throw new UserError(
        `Al bot mancano questi permessi in **${voiceChannel.name}**: ${missing.join(', ')}.`,
      );
    }
  }

  registry.get(interaction.guild).enqueue({
    soundId: entry.soundId,
    soundName: entry.soundName ?? entry.soundId,
    sourceGuildId: entry.sourceGuildId ?? interaction.guildId,
    channelId: voiceChannel.id,
    channelName: voiceChannel.name,
    userId: target.id,
  });

  await interaction.reply({
    content: `▶️ Riproduco **${entry.soundName ?? entry.soundId}** in **${voiceChannel.name}**.`,
    flags: MessageFlags.Ephemeral,
  });
}

async function handleAutocomplete(interaction) {
  if (interaction.commandName !== 'sound') return;

  const focused = interaction.options.getFocused(true);
  if (focused.name !== 'sound') {
    await interaction.respond([]);
    return;
  }

  let sounds;
  try {
    sounds = await getGuildSounds(interaction.guild);
  } catch {
    await interaction.respond([]);
    return;
  }

  const query = String(focused.value ?? '').toLowerCase();
  const matches = [...sounds.values()]
    .filter(
      (sound) =>
        sound.name?.toLowerCase().includes(query) || String(sound.soundId).includes(query),
    )
    .slice(0, 25)
    .map((sound) => ({
      name: (sound.available === false ? `⚠️ ${sound.name}` : sound.name).slice(0, 100),
      value: String(sound.soundId),
    }));

  await interaction.respond(matches);
}

export const commands = [
  new SlashCommandBuilder()
    .setName('sound')
    .setDescription('Configura il suono della soundboard riprodotto quando entri in vocale')
    .addSubcommand((subcommand) =>
      subcommand
        .setName('set')
        .setDescription('Assegna un suono della soundboard a un utente')
        .addStringOption((option) =>
          option
            .setName('sound')
            .setDescription('Suono della soundboard del server')
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addUserOption((option) =>
          option.setName('user').setDescription('Utente a cui assegnare il suono (default: te)'),
        ),
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName('remove')
        .setDescription('Rimuovi il suono assegnato')
        .addUserOption((option) =>
          option.setName('user').setDescription('Utente da cui rimuovere il suono (default: te)'),
        ),
    )
    .addSubcommand((subcommand) =>
      subcommand.setName('list').setDescription('Elenca i suoni assegnati nel server'),
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName('test')
        .setDescription('Riproduci il suono assegnato in anteprima')
        .addUserOption((option) =>
          option.setName('user').setDescription('Utente di cui provare il suono (default: te)'),
        ),
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName('sounds')
        .setDescription('Elenca i suoni disponibili nella soundboard del server'),
    ),
];

export async function handleInteraction(interaction, { store, registry }) {
  if (interaction.isAutocomplete()) {
    await handleAutocomplete(interaction);
    return;
  }

  if (!interaction.isChatInputCommand() || interaction.commandName !== 'sound') return;

  if (!interaction.inGuild() || !interaction.guildId) {
    throw new UserError('Questo comando può essere usato solo dentro un server.');
  }

  const subcommand = interaction.options.getSubcommand(true);
  switch (subcommand) {
    case 'set':
      await handleSet(interaction, store);
      break;
    case 'remove':
      await handleRemove(interaction, store);
      break;
    case 'list':
      await handleList(interaction, store);
      break;
    case 'test':
      await handleTest(interaction, store, registry);
      break;
    case 'sounds':
      await handleSounds(interaction);
      break;
    default:
      throw new UserError('Sottocomando non riconosciuto.');
  }
}
