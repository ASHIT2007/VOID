import { Router } from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { attachmentOwnerDirectory, attachmentPath, ATTACHMENT_MAX_MB } from '../lib/attachment-store.js';

export const attachmentsRouter = Router();
attachmentsRouter.use((req, res, next) => {
  if (!/^[a-zA-Z0-9-]{1,128}$/.test(req.get('x-void-user-id') || '')) { res.status(401).json({ error: 'An authenticated file owner is required.' }); return; }
  next();
});
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, callback) => {
      const directory = attachmentOwnerDirectory(req.get('x-void-user-id')!);
      mkdirSync(directory, { recursive: true });
      callback(null, directory);
    },
    filename: (_req, _file, callback) => callback(null, randomUUID()),
  }),
  limits: { fileSize: ATTACHMENT_MAX_MB * 1024 * 1024, files: 1, fields: 0 },
});
attachmentsRouter.post('/', (req, res) => {
  upload.single('file')(req, res, (error) => {
    if (error) {
      res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: error.code === 'LIMIT_FILE_SIZE'
        ? `The file exceeds the server's ${ATTACHMENT_MAX_MB} MB upload limit.` : 'Attachment upload failed.' });
      return;
    }
    if (!req.file) { res.status(400).json({ error: 'A file is required.' }); return; }
    res.json({ url: `/api/attachments/${req.file.filename}`, name: req.file.originalname, type: req.file.mimetype });
  });
});
attachmentsRouter.get('/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const filePath = attachmentPath(id, req.get('x-void-user-id')!);
    const handle = await open(filePath, 'r');
    const header = Buffer.alloc(16);
    try { await handle.read(header, 0, 16, 0); } finally { await handle.close(); }
    // Sniff safe preview formats, never trust a user-supplied HTML/SVG MIME.
    const mime = header.subarray(0, 5).toString() === '%PDF-' ? 'application/pdf'
      : header.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'image/png'
      : header[0] === 255 && header[1] === 216 && header[2] === 255 ? 'image/jpeg'
      : header.subarray(0, 3).toString() === 'GIF' ? 'image/gif'
      : header.subarray(0, 4).toString() === 'RIFF' && header.subarray(8, 12).toString() === 'WEBP' ? 'image/webp'
      : 'application/octet-stream';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', mime === 'application/octet-stream' ? 'attachment' : 'inline');
    // The configured storage root can contain hidden parent directories. Pass
    // only the validated UUID to sendFile so its dotfile check stays scoped to
    // the requested filename rather than rejecting a trusted storage root.
    res.sendFile(id, { root: attachmentOwnerDirectory(req.get('x-void-user-id')!) }, (error) => {
      if (error && !res.headersSent) res.status(404).end();
    });
  } catch { res.status(404).end(); }
});
