import { notFound } from 'next/navigation';
import ToolCheck from './tool-check';
export default function Page() { if (process.env.NODE_ENV !== 'development') notFound(); return <ToolCheck />; }
