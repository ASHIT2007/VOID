import 'server-only';
import { readPersonalization, type PersonalizationConfig } from '@void/shared/personalization.mjs';
import { serviceDb } from './server';

export async function loadPersonalization(userId: string) {
  const { data, error } = await serviceDb().from('profiles').select('system_prompt').eq('id', userId).maybeSingle();
  if (error) throw new Error('Could not load your custom instructions. Please retry.');
  return readPersonalization(data?.system_prompt);
}

export async function savePersonalization(userId: string, config: PersonalizationConfig) {
  const db = serviceDb(), system_prompt = JSON.stringify(config);
  // A partial upsert checks INSERT constraints before resolving its conflict.
  // Older profiles require email, even when the account already has a row.
  const updated = await db.from('profiles').update({ system_prompt }).eq('id', userId).select('system_prompt').maybeSingle();
  if (updated.error) throw new Error('Could not save. Your changes are kept; try again.');
  if (updated.data) return readPersonalization(updated.data.system_prompt);

  // Repair a missing profile using identity verified by Supabase, never client fields.
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error || data.user?.id !== userId) throw new Error('Sign in again to save your changes.');
  const created = await db.from('profiles').upsert({ id: userId, email: data.user.email ?? null, system_prompt }, { onConflict: 'id' }).select('system_prompt').single();
  if (created.error) throw new Error('Could not save. Your changes are kept; try again.');
  return readPersonalization(created.data.system_prompt);
}
