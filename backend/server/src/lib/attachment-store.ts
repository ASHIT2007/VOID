import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, stat } from 'node:fs/promises';
import { currentByokContext } from '../ai/byok-context.js';

export const ATTACHMENT_MAX_MB = Math.min(25, Math.max(1, Number(process.env.ATTACHMENT_MAX_MB) || 25));
export const attachmentDirectory = process.env.ATTACHMENT_STORAGE_DIR
  ? path.resolve(process.env.ATTACHMENT_STORAGE_DIR)
  : process.env.VOID_STORAGE_DIR ? path.join(process.env.VOID_STORAGE_DIR, 'attachments') : fileURLToPath(new URL('../../data/attachments/', import.meta.url));
const ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function attachmentOwnerDirectory(userId: string): string {
  if (!/^[a-zA-Z0-9-]{1,128}$/.test(userId)) throw new Error('A verified attachment owner is required');
  return path.join(attachmentDirectory, userId);
}
export function attachmentPath(id: string, userId: string): string {
  if (!ID.test(id)) throw new Error('Invalid attachment ID');
  return path.join(attachmentOwnerDirectory(userId), id);
}
export async function readStoredAttachment(url: string): Promise<Buffer | null> {
  const match = /^\/api\/attachments\/([a-f0-9-]+)$/.exec(url);
  if (!match) return null;
  const file = attachmentPath(match[1], currentByokContext()?.userId || '');
  if ((await stat(file)).size > ATTACHMENT_MAX_MB * 1024 * 1024) throw new Error(`File exceeds the ${ATTACHMENT_MAX_MB} MB upload limit.`);
  return readFile(file);
}
