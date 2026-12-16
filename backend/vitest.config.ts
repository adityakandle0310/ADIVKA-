import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.{spec,test}.ts"],
    restoreMocks: true,
    clearMocks: true,
    // Integration files share one seeded test database, so avoid cross-file
    // serializable transactions contending while those guarded tests run.
    fileParallelism: process.env.RUN_DB_INTEGRATION !== "true",
  },
});
