import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg", "puppeteer-core", "@sparticuz/chromium", "pptxgenjs"],
  // The PDF export reads these at runtime (not imported), so they must be traced into its function.
  outputFileTracingIncludes: {
    "/api/projects/\\[id\\]/outputs/\\[outputId\\]/export": [
      "./node_modules/@sparticuz/chromium/bin/**/*",
      "./node_modules/katex/dist/katex.min.css",
      "./node_modules/katex/dist/fonts/*.woff2",
      "./node_modules/@fontsource/{tinos,arimo}/*.css",
      "./node_modules/@fontsource/{tinos,arimo}/files/*-{latin,latin-ext,vietnamese}-{400,700}-{normal,italic}.woff2",
    ],
  },
  // Contact-form screenshots (3 × 1 MB); Vercel caps request bodies at 4.5 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // The account button lives in the bottom-left corner of the sidebar.
  devIndicators: { position: "bottom-right" },
};

export default nextConfig;
