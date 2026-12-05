import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { log } from './logger.js';

const EMPTY_DATA = () => ({ version: 1, guilds: {} });

/**
 * Archivio JSON semplice e senza dipendenze native.
 * Struttura:
 * {
 *   version: 1,
 *   guilds: {
 *     [guildId]: {
 *       users: {
 *         [userId]: { soundId, soundName, sourceGuildId, updatedAt }
 *       }
 *     }
 *   }
 * }
 */
export class Store {
  constructor(filePath) {
    this.filePath = filePath;
    this.data = EMPTY_DATA();
    this.writeQueue = Promise.resolve();
  }

  async load() {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.guilds && typeof parsed.guilds === 'object') {
        this.data = { version: 1, guilds: parsed.guilds };
      } else {
        log.warn(`Formato inatteso in ${this.filePath}: verrà ricreato.`);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') {
        log.warn(`Impossibile leggere ${this.filePath}: ${error.message}. Verrà creato un nuovo archivio.`);
      }
    }
  }

  getUser(guildId, userId) {
    return this.data.guilds[guildId]?.users?.[userId] ?? null;
  }

  listUsers(guildId) {
    const users = this.data.guilds[guildId]?.users;
    if (!users) return [];
    return Object.entries(users).map(([userId, entry]) => ({ userId, ...entry }));
  }

  async setUser(guildId, userId, entry) {
    if (!this.data.guilds[guildId]) this.data.guilds[guildId] = { users: {} };
    if (!this.data.guilds[guildId].users) this.data.guilds[guildId].users = {};
    this.data.guilds[guildId].users[userId] = entry;
    await this.save();
  }

  async removeUser(guildId, userId) {
    const users = this.data.guilds[guildId]?.users;
    if (!users?.[userId]) return false;
    delete users[userId];
    await this.save();
    return true;
  }

  save() {
    const snapshot = JSON.stringify(this.data, null, 2);
    this.writeQueue = this.writeQueue
      .catch(() => {})
      .then(async () => {
        await mkdir(path.dirname(this.filePath), { recursive: true });
        const temporary = `${this.filePath}.tmp`;
        await writeFile(temporary, snapshot, 'utf8');
        await rename(temporary, this.filePath);
      })
      .catch((error) => log.error(`Errore durante il salvataggio di ${this.filePath}:`, error));

    return this.writeQueue;
  }
}
