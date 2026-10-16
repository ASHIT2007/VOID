'use client';

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { BookOpen, UserRound, SlidersHorizontal, FileUp, Plus, Search, Pencil, Copy, Download, Trash2, Check, Save, RotateCcw, Eye, Loader2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { compilePersonalization, defaultPersonalization, importMarkdownSkill, parsePersonalization, uniqueSkillName, PERSONALIZATION_LIMITS as LIMITS, type PersonalizationConfig, type PersonalSkill } from '@void/shared/personalization.mjs';
import { PERSONA_PRESETS, SKILL_PRESETS } from '@/lib/personalization-presets';

const button = 'inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-500';
const secondary = `${button} border border-black/10 bg-white hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[.025] dark:hover:bg-white/[.07]`;
const primary = `${button} bg-neutral-900 text-white hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white`;
const input = 'w-full min-w-0 rounded-xl border border-black/10 bg-white px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-neutral-500 disabled:opacity-50 dark:border-white/10 dark:bg-white/[.025] dark:text-neutral-100';
const card = 'rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-white/[.02] sm:p-5';
const muted = 'text-neutral-500 dark:text-neutral-400';
const sections = [{ name: 'Preferences', icon: SlidersHorizontal }, { name: 'Persona', icon: UserRound }, { name: 'Skills', icon: BookOpen }] as const;
type Section = typeof sections[number]['name'];
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please retry.';

function TextField({ label, value, onChange, max, placeholder, rows, disabled }: { label: string; value: string; onChange: (value: string) => void; max: number; placeholder: string; rows?: number; disabled?: boolean }) {
  const id = useId();
  return <div><label htmlFor={id} className="mb-2 block text-xs font-medium">{label}</label>{rows
    ? <textarea id={id} value={value} onChange={event => onChange(event.target.value)} maxLength={max} placeholder={placeholder} rows={rows} disabled={disabled} className={`${input} resize-y leading-relaxed`} />
    : <input id={id} value={value} onChange={event => onChange(event.target.value)} maxLength={max} placeholder={placeholder} disabled={disabled} className={input} />}<p className={`mt-1.5 text-right text-[10px] ${muted}`}>{value.length.toLocaleString()} / {max.toLocaleString()}</p></div>;
}

export default function PersonalizationSettings({ preview = false, onSaved, onDirty }: { preview?: boolean; onSaved?: (config: PersonalizationConfig | null) => void; onDirty?: (dirty: boolean) => void }) {
  const [config, setConfig] = useState(defaultPersonalization), [saved, setSaved] = useState<PersonalizationConfig | null>(null);
  const [section, setSection] = useState<Section>('Preferences'), [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [importing, setImporting] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [search, setSearch] = useState('');
  const [editor, setEditor] = useState<PersonalSkill | null>(null), [deleting, setDeleting] = useState(''), [showPreview, setShowPreview] = useState(false);
  const owner = useRef(''), live = useRef(true), loadId = useRef(0), upload = useRef<HTMLInputElement>(null), id = useId();
  const dirty = saved !== null && (JSON.stringify(config) !== JSON.stringify(saved) || editor !== null), locked = loading || saving || importing;
  let validation = '', compiled = '';
  try { compiled = compilePersonalization(config); } catch (err) { validation = errorText(err); }
  const activeSkills = config.skills.filter(skill => skill.enabled), characters = activeSkills.reduce((sum, skill) => sum + skill.content.length, 0);

  const headers = useCallback(async (account: string): Promise<Record<string, string>> => {
    if (preview) return { 'Content-Type': 'application/json' };
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || session.user.id !== account || owner.current !== account) throw new Error('Your account changed. Reopen settings to continue.');
    return { 'Content-Type': 'application/json', 'x-void-user-token': session.access_token };
  }, [preview]);
  const load = useCallback(async (account: string) => {
    const ticket = ++loadId.current;
    owner.current = account; setLoading(true); setSaving(false); setImporting(false); setConfig(defaultPersonalization()); setSaved(null); setEditor(null); setError(''); setNotice(''); setSearch(''); setDeleting('');
    onSaved?.(null);
    if (!account) { setError('Sign in to save custom instructions, personas and skills.'); setLoading(false); return; }
    try {
      const response = await fetch('/api/ai/personalization', { headers: await headers(account), cache: 'no-store' });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Could not load personalization.');
      const next = parsePersonalization(body.config);
      if (!live.current || owner.current !== account || loadId.current !== ticket) return;
      setConfig(next); setSaved(next); onSaved?.(next);
    } catch (err) { if (live.current && owner.current === account && loadId.current === ticket) setError(errorText(err)); }
    finally { if (live.current && owner.current === account && loadId.current === ticket) setLoading(false); }
  }, [headers, onSaved]);
  useEffect(() => {
    live.current = true;
    let subscribed = true;
    if (preview) { queueMicrotask(() => { if (subscribed) void load('preview'); }); return () => { subscribed = false; live.current = false; }; }
    let changed = false;
    void supabase.auth.getSession().then(({ data: { session } }) => { if (subscribed && !changed) void load(session?.user.id || ''); }).catch(err => { if (subscribed) { setError(errorText(err)); setLoading(false); } });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!subscribed) return; changed = true;
      const account = session?.user.id || ''; if (account !== owner.current) void load(account);
    });
    return () => { subscribed = false; live.current = false; subscription.unsubscribe(); };
  }, [preview, load]);
  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', prevent); return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty]);

  const update = (next: PersonalizationConfig) => { setConfig(next); setNotice(''); setError(''); };
  const save = async () => {
    if (locked || editor || !saved) return;
    const account = owner.current; setSaving(true); setError(''); setNotice('');
    try {
      const normalized = parsePersonalization(config); compilePersonalization(normalized);
      const response = await fetch('/api/ai/personalization', { method: 'PUT', headers: await headers(account), body: JSON.stringify({ config: normalized }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Could not save personalization.');
      const next = parsePersonalization(body.config);
      if (!live.current || owner.current !== account) return;
      setConfig(next); setSaved(next); setNotice('Saved. Your next message will use this setup.'); onSaved?.(next);
      window.dispatchEvent(new CustomEvent('settingsUpdated', { detail: { personalization: true } }));
    } catch (err) { if (live.current && owner.current === account) setError(errorText(err)); }
    finally { if (live.current && owner.current === account) setSaving(false); }
  };
  const addSkills = (items: Array<Omit<PersonalSkill, 'id'>>) => {
    const skills = [...config.skills];
    for (const item of items) skills.push({ ...item, id: crypto.randomUUID(), name: uniqueSkillName(item.name, skills) });
    const next = parsePersonalization({ ...config, skills }); compilePersonalization(next); update(next);
  };
  const importFiles = async (files: File[]) => {
    if (locked || !files.length) return;
    const account = owner.current; setImporting(true); setError('');
    try {
      if (config.skills.length + files.length > LIMITS.skills) throw new Error('Keep up to 8 skills. Remove one before importing more.');
      const imported = await Promise.all(files.map(async file => {
        if (file.size > LIMITS.importBytes) throw new Error(`${file.name} is too large. Choose a file under 128 KB.`);
        let raw; try { raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()); }
        catch { throw new Error(`${file.name} must be a UTF-8 text file.`); }
        return importMarkdownSkill(raw, file.name);
      }));
      if (!live.current || owner.current !== account) return;
      addSkills(imported); setSection('Skills'); setNotice(`Imported ${imported.length} skill${imported.length === 1 ? '' : 's'} into your draft. Review and save to apply.`);
    } catch (err) { if (live.current && owner.current === account) setError(errorText(err)); }
    finally { if (live.current && owner.current === account) setImporting(false); if (upload.current) upload.current.value = ''; }
  };
  const commitSkill = () => {
    if (!editor) return;
    try {
      const exists = config.skills.some(skill => skill.id === editor.id);
      const next = parsePersonalization({ ...config, skills: exists ? config.skills.map(skill => skill.id === editor.id ? editor : skill) : [...config.skills, editor] });
      compilePersonalization(next); update(next); setEditor(null);
    } catch (err) { setError(errorText(err)); }
  };
  const download = (name: string, content: string, type = 'text/markdown;charset=utf-8') => {
    const url = URL.createObjectURL(new Blob([content], { type })), link = document.createElement('a'); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const key = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = event.key === 'ArrowRight' ? (index + 1) % sections.length : event.key === 'ArrowLeft' ? (index + sections.length - 1) % sections.length : event.key === 'Home' ? 0 : event.key === 'End' ? sections.length - 1 : -1;
    if (next < 0) return; event.preventDefault(); setSection(sections[next].name); document.getElementById(`${id}-tab-${next}`)?.focus();
  };

  return <div className="space-y-5 text-neutral-900 dark:text-neutral-100" onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); if (dirty && !locked) void save(); } }}>
    <header><p className={`mb-2 text-[10px] font-medium uppercase tracking-[.18em] ${muted}`}>Personalization</p><h3 className="text-2xl font-semibold tracking-tight sm:text-3xl">Make VOID yours.</h3><p className={`mt-2 max-w-xl text-sm leading-relaxed ${muted}`}>Set the way it responds. Give it a persona. Add the skills you reach for most.</p></header>
    <section className={`${card} flex items-center justify-between gap-4`}><div><h4 className="text-sm font-medium">{config.enabled ? 'Your setup is on' : 'Your setup is paused'}</h4><p className={`mt-1 text-xs leading-relaxed ${muted}`}>{config.enabled ? `${activeSkills.length} enabled skill${activeSkills.length === 1 ? '' : 's'} · ${config.persona.name || 'Default persona'}` : 'Your instructions and skills stay saved for later.'}</p></div><button type="button" role="switch" aria-checked={config.enabled} aria-label="Enable personalization" disabled={locked || !saved} onClick={() => update({ ...config, enabled: !config.enabled })} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-500 disabled:opacity-40 ${config.enabled ? 'bg-neutral-900 dark:bg-neutral-100' : 'bg-neutral-300 dark:bg-neutral-600'}`}><span className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none dark:bg-neutral-900 ${config.enabled ? 'translate-x-5' : ''}`} /></button></section>
    <nav role="tablist" aria-label="Personalization sections" className="grid grid-cols-3 gap-1 rounded-2xl border border-black/5 bg-black/[.025] p-1 dark:border-white/5 dark:bg-black/20">{sections.map(({ name, icon: Icon }, index) => <button type="button" key={name} role="tab" id={`${id}-tab-${index}`} aria-selected={section === name} aria-controls={`${id}-panel-${name}`} tabIndex={section === name ? 0 : -1} onKeyDown={event => key(event, index)} onClick={() => setSection(name)} className={`${button} min-w-0 px-1 py-3 ${section === name ? 'bg-white shadow-sm dark:bg-[#343434]' : muted}`}><Icon size={14} className="hidden min-[400px]:block" />{name}{name === 'Skills' && <span className="hidden opacity-50 sm:inline">{config.skills.length}</span>}</button>)}</nav>
    {loading ? <div role="status" className={`flex items-center gap-2 py-10 text-sm ${muted}`}><Loader2 size={16} className="animate-spin motion-reduce:animate-none" />Loading your setup…</div> : saved && <>
      <div role="tabpanel" id={`${id}-panel-${section}`} aria-labelledby={`${id}-tab-${sections.findIndex(item => item.name === section)}`}>
        {section === 'Preferences' && <div className="space-y-4"><section className={`${card} space-y-4`}><TextField label="What should VOID know about you?" value={config.about} onChange={about => update({ ...config, about })} max={LIMITS.about} placeholder="Your work, goals, experience or context that helps it answer well." rows={3} disabled={locked} /><TextField label="Custom instructions" value={config.instructions} onChange={instructions => update({ ...config, instructions })} max={LIMITS.instructions} placeholder="For example: Lead with the answer. Use examples from product design. Ask only when a missing detail matters." rows={5} disabled={locked} /></section>
          <section className={card}><h4 className="mb-4 text-sm font-medium">Response style</h4><div className="grid grid-cols-1 gap-4 min-[430px]:grid-cols-2">{([{ field: 'tone', label: 'Tone', options: [['adaptive', 'Adapt to the task'], ['warm', 'Warm'], ['direct', 'Direct'], ['formal', 'Formal']] }, { field: 'depth', label: 'Detail', options: [['adaptive', 'Adapt to the task'], ['concise', 'Concise'], ['balanced', 'Balanced'], ['detailed', 'Detailed']] }, { field: 'format', label: 'Format', options: [['adaptive', 'Choose what works'], ['prose', 'Connected prose'], ['bullets', 'Bullet points'], ['steps', 'Step by step']] }] as const).map(item => <label key={item.field} className="block text-xs font-medium">{item.label}<select disabled={locked} aria-label={item.label} value={config.response[item.field]} onChange={event => update({ ...config, response: { ...config.response, [item.field]: event.target.value } })} className={`${input} mt-2`}>{item.options.map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select></label>)}<TextField label="Preferred language" value={config.response.language} onChange={language => update({ ...config, response: { ...config.response, language } })} max={80} placeholder="Automatic, English, Hindi, Hinglish…" disabled={locked} /></div></section></div>}
        {section === 'Persona' && <div className="space-y-4"><p className={`text-xs leading-relaxed ${muted}`}>Choose a starting point or describe your own. You can change every part of it.</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{PERSONA_PRESETS.map(item => { const selected = config.persona.name === item.name && config.persona.instructions === item.instructions; return <button type="button" key={item.title} disabled={locked} aria-pressed={selected} onClick={() => update({ ...config, persona: { name: item.name, instructions: item.instructions } })} className={`rounded-2xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-neutral-500 disabled:opacity-40 ${selected ? 'border-neutral-800 bg-black/[.04] dark:border-neutral-300 dark:bg-white/[.06]' : 'border-black/10 hover:bg-neutral-50 dark:border-white/10 dark:hover:bg-white/[.03]'}`}><span className="flex items-start justify-between gap-1 text-xs font-medium">{item.title}{selected && <Check size={13} className="shrink-0" />}</span><span className={`mt-1.5 block text-[11px] leading-relaxed ${muted}`}>{item.description}</span></button>; })}</div><section className={`${card} space-y-4`}><TextField label="Persona name" value={config.persona.name} max={70} onChange={name => update({ ...config, persona: { ...config.persona, name } })} placeholder="For example: My design partner" disabled={locked} /><TextField label="How should this persona behave?" value={config.persona.instructions} max={LIMITS.persona} onChange={instructions => update({ ...config, persona: { ...config.persona, instructions } })} placeholder="Describe its perspective, strengths, communication style and how it should work with you." rows={6} disabled={locked} /><p className={`text-[11px] leading-relaxed ${muted}`}>Personas shape the conversation. Available tools and connected models still determine what VOID can do.</p></section></div>}
        {section === 'Skills' && <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><p className={`max-w-sm text-xs leading-relaxed ${muted}`}>Reusable instructions for the work you repeat. Import Markdown or text, or write your own.</p><span className={`text-[10px] ${muted}`}>{config.skills.length} / 8 skills</span></div><div className="flex flex-wrap gap-2"><button type="button" disabled={locked || !!editor || config.skills.length >= LIMITS.skills} onClick={() => { setError(''); setEditor({ id: crypto.randomUUID(), name: '', description: '', content: '', enabled: true, mode: 'relevant', source: '' }); }} className={primary}><Plus size={14} />New skill</button><button type="button" disabled={locked || !!editor || config.skills.length >= LIMITS.skills} onClick={() => upload.current?.click()} className={secondary}>{importing ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />}Import files</button><input ref={upload} type="file" aria-label="Import skill files" accept=".md,.markdown,.txt,text/markdown,text/plain" multiple className="sr-only" onChange={event => void importFiles(Array.from(event.target.files || []))} /></div>
          {editor && <section className={`${card} space-y-4`}><div className="flex items-center justify-between gap-3"><h4 className="text-sm font-medium">{config.skills.some(skill => skill.id === editor.id) ? 'Edit skill' : 'Create a skill'}</h4><button type="button" aria-label="Cancel skill editor" disabled={locked} className={`${button} p-2`} onClick={() => { setEditor(null); setError(''); }}><X size={15} /></button></div><TextField label="Skill name" value={editor.name} max={70} onChange={name => setEditor({ ...editor, name })} placeholder="For example: Product launch brief" disabled={locked} /><TextField label="When is this skill useful?" value={editor.description} max={350} onChange={description => setEditor({ ...editor, description })} placeholder="Describe the tasks where VOID should use it." rows={2} disabled={locked} /><label className="block text-xs font-medium">Apply this skill<select aria-label="Skill activation" value={editor.mode} disabled={locked} onChange={event => setEditor({ ...editor, mode: event.target.value as PersonalSkill['mode'] })} className={`${input} mt-2`}><option value="relevant">When relevant to the request</option><option value="always">Always, where compatible</option></select></label><TextField label="Skill instructions" value={editor.content} max={LIMITS.skillContent} onChange={content => setEditor({ ...editor, content })} placeholder={'# Workflow\n\nExplain the steps, quality checks and output you want.'} rows={8} disabled={locked} /><p className={`text-[10px] leading-relaxed ${muted}`}>Markdown is supported. Skills are instruction text; scripts and linked files are not executed or imported.</p><div className="flex flex-wrap gap-2"><button type="button" disabled={locked || !editor.name.trim() || !editor.content.trim()} onClick={commitSkill} className={primary}><Check size={14} />Add to setup</button><button type="button" disabled={locked} onClick={() => { setEditor(null); setError(''); }} className={secondary}>Cancel</button></div></section>}
          {!!config.skills.length && <label className="relative block"><Search size={15} className={`absolute left-3 top-3 ${muted}`} /><input aria-label="Search skills" placeholder="Search your skills" className={`${input} pl-9`} value={search} onChange={event => setSearch(event.target.value)} /></label>}
          {config.skills.filter(skill => `${skill.name} ${skill.description} ${skill.content}`.toLowerCase().includes(search.toLowerCase())).map(skill => <section key={skill.id} className={card}><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h4 className="break-words text-sm font-medium">{skill.name}</h4><p className={`mt-1.5 break-words text-xs leading-relaxed ${muted}`}>{skill.description || 'A reusable set of instructions.'}</p></div><button type="button" role="switch" aria-label={`Enable skill ${skill.name}`} aria-checked={skill.enabled} disabled={locked || !!editor} onClick={() => update({ ...config, skills: config.skills.map(item => item.id === skill.id ? { ...item, enabled: !item.enabled } : item) })} className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-500 disabled:opacity-40 ${skill.enabled ? 'bg-neutral-900 dark:bg-neutral-100' : 'bg-neutral-300 dark:bg-neutral-600'}`}><span className={`absolute left-0.5 top-0.5 size-4 rounded-full bg-white transition-transform motion-reduce:transition-none dark:bg-neutral-900 ${skill.enabled ? 'translate-x-4' : ''}`} /></button></div><div className={`mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10px] ${muted}`}><span>{skill.mode === 'always' ? 'Always' : 'When relevant'}</span><span>{skill.content.length.toLocaleString()} characters</span>{skill.source && <span className="break-all">{skill.source}</span>}</div><div className="mt-3 flex flex-wrap gap-1 border-t border-black/5 pt-2 dark:border-white/5"><button type="button" disabled={locked || !!editor} aria-label={`Edit skill ${skill.name}`} className={`${button} px-2.5 py-2 ${muted}`} onClick={() => { setEditor({ ...skill }); setError(''); }}><Pencil size={13} />Edit</button><button type="button" disabled={locked || !!editor || config.skills.length >= LIMITS.skills} aria-label={`Duplicate skill ${skill.name}`} className={`${button} px-2.5 py-2 ${muted}`} onClick={() => { try { addSkills([skill]); } catch (err) { setError(errorText(err)); } }}><Copy size={13} />Duplicate</button><button type="button" aria-label={`Download skill ${skill.name}`} className={`${button} px-2.5 py-2 ${muted}`} onClick={() => download(`${skill.name.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-|-$/g, '') || 'skill'}.md`, `---\nname: ${JSON.stringify(skill.name)}\ndescription: ${JSON.stringify(skill.description)}\n---\n\n${skill.content}\n`)}><Download size={13} />Export</button><button type="button" disabled={locked || !!editor} aria-label={`Delete skill ${skill.name}`} className={`${button} px-2.5 py-2 ${muted}`} onClick={() => setDeleting(skill.id)}><Trash2 size={13} /></button></div>{deleting === skill.id && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs"><span className={muted}>Remove this skill?</span><button type="button" className={secondary} disabled={locked} onClick={() => { update({ ...config, skills: config.skills.filter(item => item.id !== skill.id) }); setDeleting(''); }}>Remove</button><button type="button" className={button} onClick={() => setDeleting('')}>Cancel</button></div>}</section>)}
          {!config.skills.length && !editor && <div className="rounded-2xl border border-dashed border-black/10 px-5 py-7 text-center dark:border-white/10"><BookOpen size={24} className={`mx-auto mb-3 ${muted}`} /><h4 className="text-sm font-medium">A place for your best workflows.</h4><p className={`mx-auto mt-2 max-w-sm text-xs leading-relaxed ${muted}`}>Add a writing guide, review checklist, study method or your own SKILL.md file.</p></div>}
          {!!config.skills.length && !config.skills.some(skill => `${skill.name} ${skill.description} ${skill.content}`.toLowerCase().includes(search.toLowerCase())) && <p className={`py-4 text-center text-xs ${muted}`}>No skills match this search.</p>}
          <section className={card}><h4 className="text-sm font-medium">Start with a useful skill</h4><p className={`mt-1 text-xs ${muted}`}>Add a template, then make it your own.</p><div className="mt-3 grid grid-cols-1 gap-2 min-[430px]:grid-cols-2">{SKILL_PRESETS.map(skill => <button type="button" disabled={locked || !!editor || config.skills.length >= LIMITS.skills} key={skill.name} className={`${secondary} justify-start text-left`} onClick={() => { try { addSkills([skill]); } catch (err) { setError(errorText(err)); } }}><Plus size={13} className="shrink-0" />{skill.name}</button>)}</div></section><p className={`text-[10px] ${muted}`}>{characters.toLocaleString()} / 24,000 enabled instruction characters · up to 8,000 per skill</p>
        </div>}
      </div>
      <section className="border-t border-black/10 pt-4 dark:border-white/10"><button type="button" aria-expanded={showPreview} aria-controls={`${id}-preview`} className={`${button} px-0 ${muted}`} onClick={() => setShowPreview(!showPreview)}><Eye size={14} />{showPreview ? 'Hide instruction preview' : 'Preview what VOID will use'}</button>{showPreview && <pre id={`${id}-preview`} className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-black/10 bg-neutral-50 p-4 font-mono text-[11px] leading-relaxed dark:border-white/10 dark:bg-black/20">{validation || compiled || (config.enabled ? 'No custom instructions yet. VOID will adapt to your request.' : 'Personalization is paused. VOID will use its default behavior.')}</pre>}<p className={`mt-2 text-[10px] leading-relaxed ${muted}`}>Saved to your account. Enabled instructions are shared with your connected models. Your latest request takes priority. Reconnect an active voice chat to apply changes there.</p></section>
      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/10 bg-white/95 p-3 backdrop-blur-md dark:border-white/10 dark:bg-[#1e1e1e]/95"><span className={`text-[11px] ${muted}`}>{saving ? 'Saving your setup…' : editor ? 'Finish or cancel the skill editor.' : dirty ? 'Unsaved changes' : 'All changes saved'}</span><div className="flex flex-wrap gap-2"><button type="button" disabled={locked || !dirty} className={secondary} onClick={() => { if (saved) { setConfig(saved); setEditor(null); setError(''); setNotice('Changes discarded.'); } }}><RotateCcw size={13} />Discard</button><button type="button" disabled={locked || !dirty || !!editor || !!validation} className={primary} onClick={() => void save()}>{saving ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" /> : <Save size={14} />}Save setup</button></div></div>
    </>}
    {(error || validation) && <div role="alert" className="rounded-xl border border-black/15 bg-neutral-50 p-3 text-xs leading-relaxed dark:border-white/15 dark:bg-white/[.03]">{error || validation}{!saved && !loading && <button type="button" onClick={() => void load(owner.current)} className={`${button} ml-2 underline`}>Retry</button>}</div>}
    {notice && <p role="status" className={`text-xs leading-relaxed ${muted}`}>{notice}</p>}
  </div>;
}
