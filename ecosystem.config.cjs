// Configurazione PM2 per tenere il bot sempre attivo.
//
//   npm install -g pm2
//   pm2 start ecosystem.config.cjs
//   pm2 save
//   pm2 startup
//
// Su Windows usa Task Scheduler oppure pm2-windows-startup al posto di pm2 startup.

module.exports = {
  apps: [
    {
      name: 'entry-sound-bot',
      script: 'src/start.js',
      node_args: '--optimize-for-size',
      cwd: __dirname,
      autorestart: true,
      restart_delay: 5000,
      max_restarts: 50,
      kill_timeout: 20000,
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
