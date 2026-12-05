import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { REST, Routes } from 'discord.js';
import { commands } from './commands.js';
import { config } from './config.js';
import { log } from './logger.js';

/**
 * Registra i comandi slash su Discord.
 * Se i comandi non sono cambiati dall'ultima registrazione, salta l'operazione
 * (utile quando il bot viene riavviato spesso dall'hosting).
 */
export async function deployCommands({ force = false } = {}) {
  const { token, clientId, guildId } = config;

  if (!token || !clientId) {
    throw new Error('Mancano DISCORD_TOKEN e/o DISCORD_CLIENT_ID nel file .env');
  }

  const body = commands.map((command) => command.toJSON());
  const fingerprint = createHash('sha256')
    .update(JSON.stringify({ clientId, guildId, body }))
    .digest('hex');

  const hashFile = path.join(config.dataDir, 'commands.hash');

  if (!force) {
    const previous = await readFile(hashFile, 'utf8').catch(() => null);
    if (previous?.trim() === fingerprint) {
      log.info('Comandi slash già aggiornati, salto la registrazione.');
      return { skipped: true, count: body.length };
    }
  }

  const rest = new REST().setToken(token);
  const route = guildId
    ? Routes.applicationGuildCommands(clientId, guildId)
    : Routes.applicationCommands(clientId);

  const data = await rest.put(route, { body });

  await mkdir(config.dataDir, { recursive: true });
  await writeFile(hashFile, fingerprint, 'utf8');

  log.info(
    `Registrati ${data.length} comandi ${guildId ? `nel server ${guildId}` : 'globalmente'}.`,
  );

  return { skipped: false, count: data.length };
}
