import { defineConfig } from 'vite';

const target = process.env.LMS_API_TARGET || 'http://localhost:3000';
const proxy = {
  '/api/v1': { target },
  '/auth/session': { target },
};

export default defineConfig({
  server: { proxy },
  preview: { proxy },
});
