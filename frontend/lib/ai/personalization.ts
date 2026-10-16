import 'server-only';
import { readPersonalization } from '@void/shared/personalization.mjs';
import { serviceDb } from './server';

export async function loadPersonalization(userId: string) {
  const { data, error } = await serviceDb().from('profiles').select('system_prompt').eq('id', userId).maybeSingle();
  if (error) throw new Error('Could not load your custom instructions. Please retry.');
  return readPersonalization(data?.system_prompt);
}
