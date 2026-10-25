'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Brain, Check, ChevronDown, FileImage, Gauge, Mic, X } from 'lucide-react';
import { useState } from 'react';
import { PLAN_DETAILS, type AccountPlan } from '@/lib/plans';

const capabilities = [
  { icon: Brain, name: 'Reasoning', free: 'Light · Medium', pro: 'Includes Max' },
  { icon: FileImage, name: 'Images & files', free: 'Limited usage', pro: 'Full application access' },
  { icon: Mic, name: 'Voice', free: 'Not included', pro: 'Enabled' },
  { icon: Gauge, name: 'Routing', free: 'Standard priority', pro: 'Highest application priority' },
];

export default function AccountAccessPanel({ accountPlan, onClose }: { accountPlan: AccountPlan; onClose: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const reduced = useReducedMotion();
  const admin = accountPlan === 'admin-pro';
  const transition = { duration: reduced ? 0 : .24, ease: 'easeInOut' as const };

  return <motion.section id="account-plan-details" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={transition} className="overflow-hidden" aria-label="Plans and account access">
    <div className="rounded-2xl border border-neutral-200 p-4 text-neutral-950 dark:border-white/10 dark:text-white sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h4 className="text-sm font-medium">{admin ? PLAN_DETAILS.adminPro.name : PLAN_DETAILS.free.name}</h4>
        <button type="button" aria-label="Close plans and access" onClick={onClose} className="flex size-8 shrink-0 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-200 dark:hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-current"><X size={16} /></button>
      </div>
      <ul className="space-y-2">{(admin ? PLAN_DETAILS.adminPro.features : PLAN_DETAILS.free.features).map(feature => <li key={feature} className="flex items-start gap-2 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400"><Check size={13} className="mt-0.5 shrink-0" />{feature}</li>)}</ul>
      <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} aria-controls="account-capabilities" className="mt-3 flex w-full items-center justify-between rounded-xl px-1 py-3 text-xs font-medium text-neutral-600 transition-colors hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white"><span>Compare access</span><ChevronDown size={14} className={`transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} /></button>
      <motion.div id="account-capabilities" inert={!expanded} initial={false} animate={{ height: expanded ? 'auto' : 0, opacity: expanded ? 1 : 0 }} transition={transition} className="overflow-hidden">
        <div className="divide-y divide-neutral-200 rounded-2xl border border-neutral-200 px-4 dark:divide-white/[.06] dark:border-white/10">
          {capabilities.map(({ icon: Icon, name, free, pro }) => <div key={name} className="grid gap-2 py-3 sm:grid-cols-[1fr_1fr_1fr] sm:items-center"><span className="flex items-center gap-2 text-xs font-medium"><Icon size={14} className="text-neutral-500" />{name}</span><span className="text-[11px] text-neutral-500"><span className="sm:hidden">Free · </span>{free}</span><span className="text-[11px] text-neutral-700 dark:text-neutral-300"><span className="sm:hidden">Pro · </span>{pro}</span></div>)}
        </div>
      </motion.div>
      {expanded && <p className="mt-3 text-[10px] leading-relaxed text-neutral-500">Pro is administrator-only. Provider quotas apply.</p>}
    </div>
  </motion.section>;
}
