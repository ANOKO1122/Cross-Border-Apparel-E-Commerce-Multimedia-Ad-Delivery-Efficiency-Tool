import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'

export default defineConfig({
  plugins: [vue()],
  // 部署在主域名子路径 /ronghe/ 下，构建产物资源前缀必须与入口路径一致。
  base: '/ronghe/',
  test: {
    globals: true,
    environment: 'happy-dom',
    include: ['src/**/*.{test,spec}.{js,mjs}'],
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src')
    }
  },
  server: {
    port: 18080,
    host: '0.0.0.0', // 监听所有接口，允许外部访问
    proxy: {
      '/api': {
        target: 'http://localhost:18083',
        changeOrigin: true,
        // 确保代理正确转发请求头
        configure: (proxy, options) => {
          proxy.on('proxyReq', (proxyReq, req, res) => {
            // 转发原始host信息
            if (req.headers.host) {
              proxyReq.setHeader('X-Forwarded-Host', req.headers.host);
            }
          });
        }
      },
      // 代理 /temp 路径，用于访问下载的图片
      '/temp': {
        target: 'http://localhost:18083',
        changeOrigin: true
      }
    },
    force: true,
    // CSP配置：允许 FB 平台嵌入（联调期间含 localhost）
    headers: {
      'Content-Security-Policy': "default-src 'self' blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https: http:; connect-src 'self' https: http: ws: wss:; frame-src 'self'; frame-ancestors 'self' https://example.com http://localhost:5173 http://127.0.0.1:5173;"
    }
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false
  },
  optimizeDeps: {
    force: true
  }
})
