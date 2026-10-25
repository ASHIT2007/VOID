import { afterEach, describe, expect, it, vi } from 'vitest';
import { sealKey, openKey } from '../lib/ai/server';
afterEach(() => vi.unstubAllEnvs());
describe('provider-key authenticated encryption', () => {
  it('uses unique nonces and rejects ciphertext, authentication-tag and key tampering', () => {
    vi.stubEnv('ENCRYPTION_KEY', 'ab'.repeat(32)); const secret = 'test-api-key-only-for-unit-test';
    const first = sealKey(secret), second = sealKey(secret);
    expect(first.encrypted_api_key).not.toContain(secret); expect(first.key_iv).not.toBe(second.key_iv); expect(openKey(first)).toBe(secret);
    expect(() => openKey({ ...first, encrypted_api_key: (first.encrypted_api_key[0] === '0' ? '1' : '0') + first.encrypted_api_key.slice(1) })).toThrow();
    expect(() => openKey({ ...first, key_auth_tag: '00'.repeat(16) })).toThrow();
    vi.stubEnv('ENCRYPTION_KEY', 'cd'.repeat(32)); expect(() => openKey(first)).toThrow();
  });
});
