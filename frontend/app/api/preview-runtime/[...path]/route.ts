import { requireDeploymentAccess } from '@/lib/deployment-access';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

// This npm workspace hoists Three.js to the repository node_modules directory.
// Resolve its files directly: bundlers can turn require.resolve into a module ID.
const roots = [path.join(process.cwd(), 'node_modules', 'three'), path.resolve(process.cwd(), '..', 'node_modules', 'three')];
const threeRoot = roots.find(root => existsSync(path.join(root, 'build', 'three.module.js'))) || roots[1];

export async function GET(_request: Request, context: { params: Promise<{ path: string[] }> }) {
  const denied = requireDeploymentAccess(_request);
  if (denied) return denied;
  const { path: segments } = await context.params;
  const file = segments.join('/');
  if (segments.some(segment => !/^[\w.-]+$/.test(segment) || segment === '..')
    || !/^(?:build\/three\.(?:module|core)(?:\.min)?\.js|examples\/jsm\/[\w./-]+\.js)$/.test(file))
    return new Response('Not found', { status: 404 });
  try {
    const bytes = await readFile(path.join(threeRoot, ...segments));
    return new Response(bytes, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=3600' } });
  } catch (error) {
    console.warn('[preview-runtime] Could not read installed Three.js module', threeRoot, file, error);
    return new Response('Not found', { status: 404 });
  }
}
