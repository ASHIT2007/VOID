import { notFound } from 'next/navigation';
import SettingsPreview from '../dev-settings-preview/preview';

export default function Page() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <SettingsPreview initialTab="general" />;
}
