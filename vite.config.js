import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // 关键：设置为相对路径，适配 Electron 本地加载
  base: "./",
  resolve: {
    // 别名（可选，方便导入组件）
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  // 开发服务器配置（Electron 加载用）
  server: {
    port: 5173, // 默认端口，可自定义
    strictPort: true,
  },
});
