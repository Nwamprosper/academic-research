import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // Neon's pooled host is not suitable for migrations; DIRECT_URL is the optional non-pooled URL.
    // `prisma generate` runs on install before a database exists, hence the placeholder.
    url: process.env.DIRECT_URL || process.env.DATABASE_URL || "postgresql://localhost:5432/placeholder",
  },
});
