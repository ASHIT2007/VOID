import { describe, expect, it } from 'vitest';
import { compilePersonalization, defaultPersonalization, importMarkdownSkill, parsePersonalization, readPersonalization, uniqueSkillName, type PersonalSkill } from '@void/shared/personalization.mjs';
const skill = (extra: Partial<PersonalSkill> = {}): PersonalSkill => ({ id: 'skill-1', name: 'Writing', description: 'For editing drafts', content: 'Preserve the author\'s voice.', enabled: true, mode: 'relevant', source: '', ...extra });

describe('personalization contract and instruction selection', () => {
  it('keeps an empty setup out of the model context', () => expect(compilePersonalization(defaultPersonalization())).toBe(''));
  it('preserves plain and JSON-shaped legacy instructions when upgrading', () => {
    expect(readPersonalization('Answer in Hindi.').instructions).toBe('Answer in Hindi.');
    const json = '{"format":"brief"}'; expect(readPersonalization(json).instructions).toBe(json);
    const config = { ...defaultPersonalization(), instructions: 'Keep examples concrete.' };
    expect(readPersonalization(JSON.stringify(config))).toEqual(config);
  });
  it('combines persona, user context and style while preserving request and tool boundaries', () => {
    const config = defaultPersonalization(); config.about = 'I am learning design.'; config.persona = { name: 'Tutor', instructions: 'Use a worked example.' };
    config.response = { tone: 'warm', depth: 'concise', format: 'steps', language: 'Hindi' }; config.instructions = 'Use metric units.';
    const compiled = compilePersonalization(config);
    for (const text of ['Tutor', 'worked example', 'learning design', 'Tone: warm', 'Detail level: concise', 'numbered steps', 'Hindi', 'metric units', 'latest explicit request takes priority', 'not executable code']) expect(compiled).toContain(text);
  });
  it('includes enabled conditional skills but omits paused skills and source filenames', () => {
    const config = { ...defaultPersonalization(), skills: [skill({ source: 'private-filename.md' }), skill({ id: 'paused', name: 'Paused', content: 'PRIVATE PAUSED CONTENT', enabled: false })] };
    const compiled = compilePersonalization(config); expect(compiled).toContain('semantic relevance'); expect(compiled).toContain('author\'s voice');
    expect(compiled).not.toContain('PRIVATE PAUSED CONTENT'); expect(compiled).not.toContain('private-filename.md');
    expect(compilePersonalization({ ...config, enabled: false })).toBe(''); expect(parsePersonalization({ ...config, enabled: false }).skills).toHaveLength(2);
  });
  it('distinguishes always-applied instructions from relevant workflows', () => expect(compilePersonalization({ ...defaultPersonalization(), skills: [skill({ mode: 'always' })] })).toContain('Apply throughout the conversation'));
  it('rejects malformed fields, duplicate names and excessive context rather than clipping', () => {
    for (const config of [{ ...defaultPersonalization(), enabled: 'yes' }, { ...defaultPersonalization(), response: { tone: 'invalid' } }, { ...defaultPersonalization(), about: 'x'.repeat(2001) }, { ...defaultPersonalization(), instructions: 123 }]) expect(() => parsePersonalization(config)).toThrow();
    expect(() => parsePersonalization({ ...defaultPersonalization(), skills: [skill(), skill({ id: 'two', name: 'writing' })] })).toThrow('different name');
    expect(() => parsePersonalization({ ...defaultPersonalization(), skills: Array.from({ length: 4 }, (_, i) => skill({ id: `id-${i}`, name: `Skill ${i}`, content: 'x'.repeat(8000) })) })).toThrow('24,000');
    expect(() => parsePersonalization({ ...defaultPersonalization(), skills: [skill({ content: 'x'.repeat(8001) })] })).toThrow('8,000');
  });
});

describe('portable Markdown and text skills', () => {
  it('reads SKILL.md front matter with quoted names and folded descriptions', () => {
    const imported = importMarkdownSkill('\uFEFF---\r\nname: "Launch guide"\r\ndescription: >\r\n  For product launches\r\n  and release plans\r\n---\r\n# Launch\r\n\r\nDefine the audience first.', 'SKILL.md');
    expect(imported).toMatchObject({ name: 'Launch guide', description: 'For product launches and release plans', content: '# Launch\n\nDefine the audience first.', mode: 'relevant', source: 'SKILL.md' });
  });
  it('imports plain text and heading-based Markdown with no front matter', () => {
    expect(importMarkdownSkill('Define the target audience.', 'launch-guide.txt').name).toBe('launch guide');
    expect(importMarkdownSkill('# Review checklist\nCheck edge cases.', 'guide.md').name).toBe('Review checklist');
  });
  it('round-trips exported metadata with quotes and Unicode', () => {
    const original = skill({ name: 'Writer "A"', description: 'For हिन्दी drafts' });
    const raw = `---\nname: ${JSON.stringify(original.name)}\ndescription: ${JSON.stringify(original.description)}\n---\n\n${original.content}\n`;
    expect(importMarkdownSkill(raw, 'writer.md')).toMatchObject({ name: original.name, description: original.description, content: original.content });
  });
  it('rejects empty, oversized, binary and unsupported imports', () => {
    for (const [raw, name] of [['', 'empty.md'], ['---\nname: Empty\n---', 'empty.md'], ['a\0b', 'bad.txt'], ['code', 'run.js'], ['x'.repeat(8001), 'long.md']]) expect(() => importMarkdownSkill(raw, name)).toThrow();
  });
  it('avoids overwriting a skill when importing or duplicating its name', () => {
    expect(uniqueSkillName('Writing', [skill(), skill({ name: 'Writing (2)' })])).toBe('Writing (3)');
    expect(uniqueSkillName('Research', [skill()])).toBe('Research');
  });
});
