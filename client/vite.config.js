import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const apiOrigin = env.VITE_API_URL?.startsWith('http')
    ? new URL(env.VITE_API_URL).origin : 'http://localhost:3000';
  return { server: { proxy: { '/catalog/print': apiOrigin } } };
});
