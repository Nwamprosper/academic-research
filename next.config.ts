import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],
  // The account button lives in the bottom-left corner of the sidebar.
  devIndicators: { position: "bottom-right" },
};

export default nextConfig;
