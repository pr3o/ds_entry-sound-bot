import { deployCommands } from './deploy.js';
import { log } from './logger.js';

try {
  await deployCommands();
} catch (error) {
  log.error('Registrazione automatica dei comandi non riuscita:', error);
  process.exit(1);
}

await import('./index.js');
