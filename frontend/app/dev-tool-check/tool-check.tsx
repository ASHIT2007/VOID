'use client';
import { useState } from 'react';
import { runDeviceCode } from '@/lib/workspace/run-code';
import { generateDeviceFile, type GeneratedFile } from '@/lib/workspace/generate-file';
import { readDeviceFile } from '@/lib/workspace/read-file';
import VoidWordmark from '@/components/VoidWordmark';
export default function ToolCheck() {
  const [results, setResults] = useState<string[]>([]), [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<Array<GeneratedFile & { url: string }>>([]);
  const record = (message: string) => setResults(previous => [...previous, message]);
  const run = async () => {
    setBusy(true); setResults([]); for (const file of files) URL.revokeObjectURL(file.url); setFiles([]);
    const check = async (name: string, operation: () => Promise<void>) => { try { await operation(); record(`PASS — ${name}`); } catch (error) { record(`FAIL — ${name}: ${error instanceof Error ? error.message : String(error)}`); } };
    await check('JavaScript calculation, async output and host isolation', async () => {
      const output = await runDeviceCode('console.log([1,2,3].reduce((a,b)=>a+b,0)); Promise.resolve(12).then(v=>console.log(v)); console.log(typeof fetch,typeof process,typeof document);', 'javascript');
      if (!/6\s+undefined undefined undefined\s+12/.test(output)) throw new Error(output);
    });
    await check('Python standard library and network isolation', async () => {
      const code = `import statistics, js\nprint(sum(range(11)))\nprint(statistics.mean([2,4,6]))\nprint('DOM', hasattr(js, 'document'))\ntry:\n    await js.fetch('https://example.com')\n    print('NETWORK OPEN')\nexcept Exception:\n    print('NETWORK BLOCKED')`;
      const output = await runDeviceCode(code, 'python', record);
      if (!output.includes('55') || !output.includes('4') || !output.includes('DOM False') || !output.includes('NETWORK BLOCKED') || output.includes('NETWORK OPEN')) throw new Error(output);
    });
    const chart = { type: 'bar', labels: ['A', 'B'], values: [12, 27] };
    const jobs: Array<[string, Record<string, unknown>, string, string]> = [
      ['generate_document', { title: 'VOID audit document', sections: [{ heading: 'Evidence', text: 'Actual browser-generated content.', table: [['Category', 'Value'], ['A', '12']] }] }, 'word/document.xml', 'Actual browser-generated content.'],
      ['generate_presentation', { title: 'VOID audit presentation', slides: [{ title: 'Evidence', text: 'Actual browser-generated content.' }, { title: 'Chart', chart }] }, 'ppt/charts/chart1.xml', '27'],
      ['generate_spreadsheet', { title: 'VOID audit spreadsheet', sheets: [{ name: 'Data', rows: [['Category', 'Value'], ['A', 12], ['B', 27]], chart }] }, 'xl/charts/chart1.xml', '27'],
      ['generate_pdf', { title: 'VOID audit PDF', sections: [{ heading: 'Evidence', text: 'Actual browser-generated content.' }] }, '', ''],
    ];
    for (const [name, args, part, expected] of jobs) await check(name.replace('generate_', '') + ' real file and content', async () => {
      const file = await generateDeviceFile(name, args);
      if (part) {
        const { default: JSZip } = await import('jszip'); const zip = await JSZip.loadAsync(await file.blob.arrayBuffer());
        if (!(await zip.file(part)?.async('string'))?.includes(expected)) throw new Error('Missing real document/chart part');
        const extracted = await readDeviceFile(new File([file.blob], file.filename)); if (!extracted?.includes(name === 'generate_document' ? 'Actual browser-generated content.' : name === 'generate_presentation' ? 'Evidence' : '12')) throw new Error('File could not be read back');
      } else if (!(await file.blob.text()).startsWith('%PDF-')) throw new Error('Invalid PDF');
      setFiles(previous => [...previous, { ...file, url: URL.createObjectURL(file.blob) }]);
    });
    setBusy(false);
  };
  return <main className="min-h-screen bg-neutral-950 text-neutral-100 p-8 max-w-5xl mx-auto"><VoidWordmark tone="white" className="w-28 mb-8" /><h1 className="text-2xl font-semibold">Tool execution checks</h1><p className="text-neutral-400 my-4">Development only. Runs the actual isolated browser runtimes and creates downloadable Office files with native charts.</p><button className="border border-neutral-500 rounded-lg px-5 py-3 disabled:opacity-40" disabled={busy} onClick={() => void run()}>{busy ? 'Running checks…' : 'Run checks'}</button><div role="status" className="my-6 space-y-2">{results.map((result, index) => <p key={index}>{result}</p>)}</div><div className="flex flex-col gap-3">{files.map(file => <a key={file.filename} download={file.filename} href={file.url} className="underline">{file.filename} ({file.blob.size.toLocaleString()} bytes)</a>)}</div></main>;
}
