import { NextRequest, NextResponse } from 'next/server';
import { requireDeploymentAccess } from './lib/deployment-access';
import { backendUrl } from './lib/backend';

export function proxy(request: NextRequest) {
  // Legacy static media has no reliable owner metadata. Never guess an owner.
  const legacyMedia = (value: string) => {
    let decoded = value;
    for (let attempt = 0; attempt < 3; attempt++) {
      try { const next = decodeURIComponent(decoded); if (next === decoded) break; decoded = next; } catch { break; }
    }
    return decoded.replace(/\\/g, '/').split('/').some(segment => segment.toLowerCase() === 'generated_posters');
  };
  let legacy = legacyMedia(request.nextUrl.pathname);
  if (request.nextUrl.pathname === '/_next/image') {
    try {
      const image = new URL(request.nextUrl.searchParams.get('url') || '', request.url);
      legacy ||= image.origin === request.nextUrl.origin && legacyMedia(image.pathname);
    } catch { /* The image optimizer rejects malformed targets itself. */ }
  }
  if (legacy) return new Response('This legacy visual needs to be regenerated.', { status: 410 });
  if (request.nextUrl.pathname === '/api/health') return NextResponse.next();
  // Immutable public runtime libraries must load from an opaque sandbox origin.
  // Keep this allowlist exact: application pages, API and user files remain gated.
  if (/^\/sandbox-runtime\/(?:worker\.js|emscripten-module\.wasm|pyodide\.js|pyodide\.asm\.mjs|pyodide\.asm\.wasm|python_stdlib\.zip|pyodide-lock\.json|NOTICES\.txt)$/.test(request.nextUrl.pathname)) return NextResponse.next();
  // The backend authenticates socket upgrades using one-use, 60-second tickets.
  // Resolve at runtime so the private backend can change after the build.
  if (request.nextUrl.pathname === '/api/voice-stream') {
    return NextResponse.rewrite(new URL(backendUrl(`/api/voice-stream${request.nextUrl.search}`)));
  }
  return requireDeploymentAccess(request) || NextResponse.next();
}

export const config = { matcher: '/:path*' };
