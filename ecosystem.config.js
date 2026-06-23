// ecosystem.config.js
module.exports = {
  apps: [
    {
      name: 'anonchat-server',
      // Use cwd so process.cwd() = server/ (matches dev mode behavior).
      // This ensures dotenv finds server/.env and LOCAL_UPLOAD_DIR resolves to server/uploads/.
      cwd: './server',
      script: './dist/index.js',
      instances: process.env.PM2_INSTANCES || 'max', // 'max' = one per CPU core
      exec_mode: 'cluster',
      max_memory_restart: '500M',

      // Environment — these override .env values.
      // Critical vars like DATABASE_URL, JWT_SECRET, SERVER_URL should be set in server/.env
      // or added here for production deployment.
      env: {
        NODE_ENV: 'production',
        PORT: 3001,
        SCALE_MODE: 'community',
      },

      // Graceful startup & shutdown
      wait_ready: true,
      listen_timeout: 10000,
      kill_timeout: 5000,
      shutdown_with_message: true,

      // Logging
      error_file: './logs/error.log',
      out_file: './logs/out.log',
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',

      // Auto-restart on crash
      autorestart: true,
      max_restarts: 10,
      restart_delay: 1000,

      // Watch (disable in production)
      watch: false,
    },
  ],
};
