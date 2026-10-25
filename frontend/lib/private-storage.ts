import 'server-only';
import path from 'node:path';

export function privateDirectory(kind: 'generated-images' | 'posters', userId: string): string {
  if (!/^[a-zA-Z0-9-]{1,128}$/.test(userId)) throw new Error('A verified storage owner is required.');
  const root = process.env.VOID_STORAGE_DIR || path.resolve(process.cwd(), '..', 'data');
  return path.join(root, kind, userId);
}
