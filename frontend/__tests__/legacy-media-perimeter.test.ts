import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from '../proxy';
describe('retired public media perimeter', () => {
  it.each([
    '/generated_posters/old.svg', '/GENERATED_POSTERS/old.svg', '/%67enerated_posters/old.svg',
    '/%2567enerated_posters/old.svg', '/generated_posters%2Fold.svg',
    '/_next/image?url=%2Fgenerated_posters%2Fold.svg&w=640&q=75',
    '/_next/image?url=%2F%2567enerated_posters%2Fold.svg&w=640&q=75',
  ])('blocks legacy ownership-free media at %s', path => {
    expect(proxy(new NextRequest('http://localhost:3000' + path)).status).toBe(410);
  });
});
