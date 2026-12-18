// PM2 process file for the Janai backend on the VPS. Start or update with:
//   pm2 startOrReload deploy/ecosystem.config.cjs --update-env && pm2 save
// Settings and secrets stay in backend/.env (read by the backend itself), never in this file.
const path = require('node:path')

module.exports = {
  apps: [
    {
      name: 'janai-api',
      cwd: path.join(__dirname, '..', 'backend'),
      script: 'server.js',
      // Exactly ONE process: live updates (Socket.IO rooms) and the SMS gateway's timers live in memory.
      // Several processes would need a Redis adapter and sticky sessions first.
      exec_mode: 'fork',
      instances: 1,
      env: { NODE_ENV: 'production' },
      max_memory_restart: '500M',
      // Back off instead of restarting in a tight loop (for example while the database is unreachable).
      exp_backoff_restart_delay: 200,
      kill_timeout: 5000,
      time: true,
    },
  ],
}
