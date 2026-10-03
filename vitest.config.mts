import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // The real package throws outside a React Server Components bundle.
      "server-only": fileURLToPath(new URL("./src/lib/ai/__tests__/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    restoreMocks: true,
    unstubEnvs: true,
    env: {
      ANTHROPIC_API_KEY: "",
      ANTHROPIC_MODEL_OPUS: "",
      ANTHROPIC_MODEL_SONNET: "",
      OPENAI_API_KEY: "",
      OPENAI_MODEL: "",
      OPENAI_EMBEDDING_MODEL: "",
      OPENAI_EMBEDDING_DIMENSIONS: "",
      BLOB_READ_WRITE_TOKEN: "",
    },
  },
});
