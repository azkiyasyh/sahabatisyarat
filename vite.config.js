import { defineConfig } from 'vite';

export default defineConfig({
  // Ganti 'nama-repositori-nona' dengan nama folder/project yang akan dibuat di GitHub nanti
  base: '/meet-isyarat/', 
  server: {
    allowedHosts: [
      'localhost',
      '.ngrok-free.app',
      '.ngrok-free.dev'
    ]
  }
});