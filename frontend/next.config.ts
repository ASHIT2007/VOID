import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import path from "path";

export default function nextConfig(phase: string): NextConfig {
  return {
    webpack(config, { isServer, webpack }) {
      if (!isServer) {
        // PptxGenJS declares these as browser-disabled modules. Webpack needs
        // the node: scheme normalized before applying that browser mapping.
        config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^node:(?:fs|https)$/, (resource: { request: string }) => {
          resource.request = resource.request.slice(5);
        }));
        config.resolve.fallback = { ...config.resolve.fallback, fs: false, https: false };
      }
      return config;
    },
    poweredByHeader: false,
    experimental: { proxyClientMaxBodySize: '26mb', agentUpgrade: 'security' },
    async headers() {
      return [{ source: '/sandbox-runtime/:path*', headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }, { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' }] }, { source: '/:path*', headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      ] }];
    },
    // A validation build must never overwrite the live development server's
    // route manifest. Sharing `.next` made every `/api/*` route return the
    // framework 404 page until the dev process was restarted.
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : process.env.VERCEL ? ".next" : ".next-build",
    serverExternalPackages: ['pdf-parse', 'pdfjs-dist'],
    outputFileTracingExcludes: {
      '/*': ['.next-dev/**/*', '.next-build/cache/**/*', 'scratch/**/*', '../data/**/*', '../backend/server/data/**/*', 'public/generated_posters/**/*', '.env*'],
    },
    outputFileTracingIncludes: {
      '/api/preview-runtime/*': ['../node_modules/three/build/*.js', '../node_modules/three/examples/jsm/**/*.js'],
    },
    turbopack: {
      root: path.resolve(__dirname, ".."),
    },
  };
}
