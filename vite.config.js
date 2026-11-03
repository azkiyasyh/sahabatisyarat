import { defineConfig } from 'vite';

export default defineConfig({
  // Gunakan './' agar path asset relatif dan fleksibel di GitHub Pages tanpa error 404
  base: './', 
  server: {
    allowedHosts: [
      'localhost',
      '.ngrok-free.app',
      '.ngrok-free.dev'
    ]
  }
});
