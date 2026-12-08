import path from "node:path";
import { defineConfig } from "vitest/config";

const hasFirestoreEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./client"),
      "@shared": path.resolve(__dirname, "./shared"),
    },
  },
  test: {
    exclude: hasFirestoreEmulator
      ? ["**/node_modules/**", "**/dist/**"]
      : ["**/node_modules/**", "**/dist/**", "firestore.rules.spec.ts"],
  },
});
