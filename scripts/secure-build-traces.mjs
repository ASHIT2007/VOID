import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDirName = process.env.VERCEL ? '.next' : '.next-build';
const build = path.join(root, 'frontend', distDirName);
const normalize = value => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
const privateRoots = [
  'data', 'backend/server/data', 'frontend/.next-dev', `frontend/${distDirName}/cache`,
  'frontend/public/generated_posters', 'frontend/scratch',
  process.env.VOID_STORAGE_DIR, process.env.ATTACHMENT_STORAGE_DIR,
].filter(Boolean).map(value => normalize(path.resolve(root, value)));
if (privateRoots.some(directory => normalize(root) === directory || normalize(root).startsWith(directory + path.sep))) {
  throw new Error('Use a dedicated storage directory that does not contain application source');
}
function privateFile(filename) {
  const resolved = normalize(filename);
  return path.basename(resolved).startsWith('.env') || privateRoots.some(directory => resolved === directory || resolved.startsWith(directory + path.sep));
}
let checked = 0, removed = 0;
async function visit(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) { if (entry.name !== 'cache') await visit(filename); continue; }
    if (!entry.isFile() || !entry.name.endsWith('.nft.json')) continue;
    const trace = JSON.parse(await readFile(filename, 'utf8')); checked++;
    const files = trace.files.filter(file => !privateFile(path.resolve(directory, file)));
    removed += trace.files.length - files.length;
    if (files.length !== trace.files.length) await writeFile(filename, JSON.stringify({ ...trace, files }));
    const saved = JSON.parse(await readFile(filename, 'utf8'));
    if (saved.files.some(file => privateFile(path.resolve(directory, file)))) throw new Error('Private runtime data remains in a release trace');
  }
}
await visit(build);
if (!checked) throw new Error('No production dependency traces were found');
console.log(`Release traces checked: ${checked}; private/cache references removed: ${removed}. Runtime files were not modified.`);
