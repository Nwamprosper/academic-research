import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pptxgenjs is deliberately not external: its package has no "type": "module" but its `import` build is ESM, so
  // Node fails to load it from node_modules on Vercel ("Cannot use import statement outside a module"). Bundled, it works.
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg", "puppeteer-core", "@sparticuz/chromium"],
  // The PDF export reads these at runtime (not imported), so they must be traced into its function.
  outputFileTracingIncludes: {
    // Lifecycle email templates are read from disk at runtime.
    "/*": ["./src/app/(auth)/verify-email/*.{html,txt}"],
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
  // Groups moved under Account; old links and bookmarks keep working.
  async redirects() {
    return [
      { source: "/groups", destination: "/account/groups", permanent: false },
      { source: "/groups/:code", destination: "/account/groups/:code", permanent: false },
    ];
  },
  // The account button lives in the bottom-left corner of the sidebar.
  devIndicators: { position: "bottom-right" },
};

export default nextConfig;
