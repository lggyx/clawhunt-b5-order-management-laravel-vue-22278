import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// TODO(22278): 旧版没有 /api dev 代理。
export default defineConfig({
  plugins: [vue()],
  server: { port: 5173 },
});
