module.exports = {
  apps: [
    {
      name: 'lcw-api',
      cwd: __dirname + '/backend/api',
      script: 'dist/main.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      kill_timeout: 5000,
      wait_ready: false,
      listen_timeout: 10000,
      env_production: {
        NODE_ENV: 'production',
        PORT: 4000,
      },
      env_staging: {
        NODE_ENV: 'staging',
        PORT: 4001,
      },
      out_file: '/var/log/lcw/lcw-api-out.log',
      error_file: '/var/log/lcw/lcw-api-error.log',
      merge_logs: true,
      time: true,
    },
  ],
};
