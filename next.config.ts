import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg", "puppeteer-core", "@sparticuz/chromium", "pptxgenjs"],
  // The PDF export reads these at runtime (not imported), so they must be traced into its function.
  outputFileTracingIncludes: {
    "/api/projects/\\[id\\]/outputs/\\[outputId\\]/export": [
      "./node_modules/@sparticuz/chromium/bin/**/*",
      "./node_modules/katex/dist/katex.min.css",
      "./node_modules/katex/dist/fonts/*.woff2",
      "./node_modules/@fontsource/source-serif-4/*.css",
      "./node_modules/@fontsource/source-serif-4/files/source-serif-4-{latin,latin-ext,vietnamese}-{400,700}-{normal,italic}.woff2",
    ],
  },
  // The account button lives in the bottom-left corner of the sidebar.
  devIndicators: { position: "bottom-right" },
};

export default nextConfig;
