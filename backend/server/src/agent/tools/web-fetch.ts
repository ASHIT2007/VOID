import { registerTool, type ToolResult } from '../tool-registry.js';
import { safePublicFetch } from '@void/shared/safe-fetch.mjs';
import { JSDOM } from 'jsdom';

export function registerWebFetchTools(): void {
  registerTool('web_fetch', {
    type: 'function', function: { name: 'web_fetch', description: 'Read a public HTTP(S) page. Scripts are not executed. Returns actual retrieved text and its source URL.',
      parameters: { type: 'object', properties: { url: { type: 'string', description: 'Public HTTP(S) URL to read' } }, required: ['url'] } },
  }, async (args): Promise<ToolResult> => {
    if (typeof args.url !== 'string' || !args.url.trim() || args.url.length > 4000) return { content: 'A public URL is required (maximum 4,000 characters).', error: 'invalid_url' };
    try {
      const response = await safePublicFetch(args.url, { maxBytes: 2 * 1024 * 1024, signal: AbortSignal.timeout(15_000) });
      if (!response.ok) throw new Error(`Page returned HTTP ${response.status}`);
      const mime = (response.headers.get('content-type') || '').toLowerCase();
      if (mime && !/text\/|application\/(?:json|xml|xhtml\+xml)/.test(mime)) throw new Error('This URL is not a readable text page. Use file reading for documents.');
      const text = await response.text();
      let content = text, title = args.url;
      if (/html/i.test(mime) || /^\s*(?:<!doctype html|<html)/i.test(text)) {
        const dom = new JSDOM(text);
        try {
          const doc = dom.window.document;
          title = doc.title.trim() || title;
          doc.querySelectorAll('script,style,noscript,template,svg').forEach(node => node.remove());
          content = (doc.querySelector('main,article') || doc.body).textContent || '';
        } finally { dom.window.close(); }
      }
      content = content.replace(/\s+/g, ' ').trim();
      if (!content) throw new Error('This page returned no readable text. It may require JavaScript or a login.');
      const truncated = content.length > 16_000;
      const excerpt = content.slice(0, 16_000);
      return { content: `Title: ${title}\nURL: ${args.url}\n---\n${excerpt}${truncated ? '\n[Page text truncated at 16,000 characters.]' : ''}`,
        sources: [{ url: args.url, title, content: excerpt.slice(0, 300) }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Page could not be read';
      return { content: `Could not read this page: ${message}`, error: message };
    }
  }, { readOnly: true, requiresConfirmation: false, category: 'retrieval' });
}
registerWebFetchTools();
