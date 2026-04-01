import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: {
    port: 3000,
    open: true,
  },
  ...(mode === 'e2e' ? {
    resolve: {
      alias: {
        'aws-amplify/auth': path.resolve(__dirname, 'src/test/e2e-auth-stub.ts'),
      },
    },
    build: {
      rollupOptions: {
        input: { index: 'e2e.html' },
        output: {
          entryFileNames: 'assets/[name]-[hash].js',
        },
      },
    },
  } : {}),
}))
