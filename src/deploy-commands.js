import { deployCommands } from './deploy.js';

try {
  await deployCommands({ force: true });
} catch (error) {
  console.error('❌ Registrazione dei comandi non riuscita:');
  console.error(error);
  process.exit(1);
}
