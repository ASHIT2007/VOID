const previewLimit = 95000;
function officeText(xml: string) {
  if (xml.length > 10000000) throw new Error('This document is too large to extract safely.');
  return xml.replace(/<(?:w|a):tab\b[^>]*\/>/g, '\t').replace(/<(?:w|a):br\b[^>]*\/>/g, '\n').replace(/<\/w:tc>/g, '\t').replace(/<\/(?:w|a):p>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&(?:amp|lt|gt|quot|apos|#x[\da-f]+|#\d+);/gi, entity => {
      const named: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
      if (!entity.startsWith('&#')) return named[entity.toLowerCase()] || entity;
      const value = entity.slice(2, -1); const code = value[0].toLowerCase() === 'x' ? parseInt(value.slice(1), 16) : Number(value);
      return code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
    });
}
/** Local formats never leave the device merely to extract their text. */
export async function readDeviceFile(file: File): Promise<string | null> {
  if (file.size > 15000000) throw new Error('Choose a file smaller than 15 MB.');
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'docx') {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const parts = zip.file(/^word\/(?:document|header\d+|footer\d+)\.xml$/);
    if (!parts.length) throw new Error('The selected file has no Word document content.');
    const paragraphs: string[] = [];
    for (const part of parts) {
      paragraphs.push(officeText(await part.async('string')));
      if (paragraphs.join('\n').length >= previewLimit) break;
    }
    return paragraphs.join('\n').slice(0, previewLimit);
  }
  if (extension === 'pptx') {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const parts = zip.file(/^ppt\/slides\/slide\d+\.xml$/).sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }));
    if (!parts.length) throw new Error('The selected file has no PowerPoint slide content.');
    // A reordered deck keeps the original part filenames; use its slide list.
    const presentation = zip.file('ppt/presentation.xml'), relationships = zip.file('ppt/_rels/presentation.xml.rels');
    let ordered = parts;
    if (presentation && relationships) {
      const targets = new Map<string, string>();
      for (const match of (await relationships.async('string')).matchAll(/<Relationship\b[^>]*>/g)) {
        const id = match[0].match(/\bId="([^"]+)"/), target = match[0].match(/\bTarget="([^"]+)"/);
        if (id && target && /^(?:\/ppt\/)?slides\/slide\d+\.xml$/.test(target[1])) targets.set(id[1], target[1].startsWith('/') ? target[1].slice(1) : `ppt/${target[1]}`);
      }
      const orderedParts = [...(await presentation.async('string')).matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)].map(match => zip.file(targets.get(match[1]) || '')).filter(part => part !== null);
      if (orderedParts.length === parts.length) ordered = orderedParts;
    }
    const slides: string[] = [];
    for (const [index, part] of ordered.slice(0, 100).entries()) {
      slides.push(`Slide ${index + 1}\n${officeText(await part.async('string'))}`);
      if (slides.join('\n\n').length >= previewLimit) break;
    }
    return slides.join('\n\n').slice(0, previewLimit);
  }
  if (['xlsx', 'xls'].includes(extension || '')) {
    const XLSX = await import('xlsx'); const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellFormula: false, bookVBA: false });
    return workbook.SheetNames.filter((name, index) => !(workbook.Workbook?.Sheets?.[index]?.Hidden === 2 && /^_VOID_Chart\d+$/.test(name))).slice(0, 20)
      .map(name => `Sheet: ${name}\n${XLSX.utils.sheet_to_csv(workbook.Sheets[name]).slice(0, 20000)}`).join('\n\n').slice(0, previewLimit);
  }
  if (['txt', 'md', 'csv', 'tsv', 'json', 'js', 'jsx', 'ts', 'tsx', 'py', 'sql', 'css', 'html', 'xml', 'yaml', 'yml', 'log'].includes(extension || '') || file.type.startsWith('text/')) return (await file.text()).slice(0, previewLimit);
  // PDF/OCR and vision use the existing configured-service path after approval.
  return null;
}
