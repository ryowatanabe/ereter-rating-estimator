import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // GitHub Pages では https://<user>.github.io/<repo>/ で配信される
  base: "/ereter-rating-estimator/",
  plugins: [react()],
  // 推定パラメータ (約 1.2MB) を同梱するため、既定の警告値を超える
  build: { chunkSizeWarningLimit: 1600 },
  test: { include: ["tests/**/*.test.{ts,tsx}"] },
});
