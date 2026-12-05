import 'dotenv/config';
import path from 'node:path';

function toNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

export const config = {
  token: process.env.DISCORD_TOKEN?.trim() ?? '',
  clientId: process.env.DISCORD_CLIENT_ID?.trim() ?? '',
  guildId: process.env.GUILD_ID?.trim() || null,
  dataDir: path.resolve(process.env.DATA_DIR?.trim() || 'data'),
  leaveDelayMs: Math.max(0, toNumber(process.env.LEAVE_DELAY_MS, 1500)),
  playOnMove: toBoolean(process.env.PLAY_ON_MOVE, false),
  // Quanto attendere dopo aver fatto partire un suono (la soundboard dura al massimo ~5,2 s).
  soundboardWaitMs: Math.max(1000, toNumber(process.env.SOUNDBOARD_WAIT_MS, 5500)),
};
