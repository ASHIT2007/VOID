'use client';

import Skeleton from './ui/Skeleton';

const panel = 'rounded-2xl border border-white/[.08] bg-[#161616]';

function Node() {
  return (
    <div className="orchestration-node !cursor-default pointer-events-none">
      <div className="orchestration-provider-icon overflow-hidden">
        <Skeleton tone="dark" className="size-full rounded-full" />
      </div>
      <div className="orchestration-node-label pointer-events-none">
        <Skeleton tone="dark" className="h-2.5 w-14 max-w-full rounded" />
        <Skeleton tone="dark" className="mt-1 h-2 w-16 max-w-full rounded" />
      </div>
    </div>
  );
}

const network = [{ x: 50, y: 12 }, { x: 85, y: 46 }, { x: 50, y: 80 }, { x: 15, y: 46 }];

function OrchestrationSkeleton() {
  return (
    <>
      <div className="orchestration-panel overflow-hidden rounded-2xl border border-white/10">
        <div className="border-b border-white/[.06] p-4 sm:p-5">
          <div className="flex h-8 items-center justify-between gap-3">
            <Skeleton tone="dark" className="h-2.5 w-14 rounded" />
            <div className="flex gap-1">
              {[0, 1].map(id => <Skeleton key={id} tone="dark" className="size-8 rounded-lg" />)}
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {[0, 1, 2].map(id => <Skeleton key={id} tone="dark" className="size-14 rounded-2xl" />)}
          </div>
        </div>
        <div className="orchestration-canvas px-3 pb-4 pt-4 sm:px-6 sm:pb-5 sm:pt-5">
          <div className="orchestration-network" data-node-count={network.length}>
            <svg className="orchestration-connections" viewBox="0 0 600 600" preserveAspectRatio="none">
              {network.map(({ x, y }, id) => <path key={id} d={`M300 276 L${x * 6} ${y * 6}`} />)}
            </svg>
            <div className="orchestration-position orchestration-primary" style={{ left: '50%', top: '46%' }}><Node /></div>
            {network.map(({ x, y }, id) => <div key={id} className="orchestration-position" style={{ left: `${x}%`, top: `${y}%` }}><Node /></div>)}
          </div>
          <div className="flex justify-center pt-1"><Skeleton tone="dark" className="size-8 rounded-lg" /></div>
        </div>
        <div className="border-t border-white/[.08] p-4 sm:p-5">
          <div className="mb-3 flex h-4 items-center"><Skeleton tone="dark" className="h-3 w-16 rounded" /></div>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            {[0, 1].map(id => (
              <div key={id} className="space-y-2">
                <Skeleton tone="dark" className="h-3 w-14 rounded" />
                <Skeleton tone="dark" className="h-11 w-full rounded-xl" />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-white/10 pt-4">
        <Skeleton tone="dark" className="h-3 w-16 rounded" />
        <Skeleton tone="dark" className="h-10 w-24 rounded-xl" />
      </div>
    </>
  );
}

function ProviderRow() {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <Skeleton tone="dark" className="size-8 shrink-0 rounded-lg" />
        <div className="min-w-0 space-y-1.5">
          <Skeleton tone="dark" className="h-3 w-28 max-w-full rounded" />
          <Skeleton tone="dark" className="h-2.5 w-16 rounded" />
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Skeleton tone="dark" className="h-5 w-9 rounded-full" />
        <Skeleton tone="dark" className="size-6 rounded-lg" />
        <Skeleton tone="dark" className="size-6 rounded-lg" />
      </div>
    </div>
  );
}

function AccordionRow() {
  return (
    <div className="flex items-center gap-3 p-4 sm:p-5">
      <Skeleton tone="dark" className="size-9 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Skeleton tone="dark" className="h-3.5 w-24 rounded" />
        <Skeleton tone="dark" className="h-2.5 w-32 rounded" />
      </div>
      <Skeleton tone="dark" className="size-4 shrink-0 rounded" />
    </div>
  );
}

export default function ProviderSettingsSkeleton({ view }: { view: 'providers' | 'orchestration' | 'routing' }) {
  return (
    <div role="status" aria-label={`Loading ${view === 'providers' ? 'AI providers' : view} settings`} aria-busy="true" className="mx-auto max-w-2xl space-y-5 pb-8">
      <span className="sr-only">Loading settings</span>
      <div aria-hidden="true" className={view === 'orchestration' ? 'space-y-6' : 'space-y-5'}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {view === 'providers' ? (
            <div className="space-y-2">
              <Skeleton tone="dark" className="h-5 w-28 rounded" />
              <Skeleton tone="dark" className="h-2.5 w-36 rounded" />
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <Skeleton tone="dark" className="size-5 rounded" />
              <Skeleton tone="dark" className="h-5 w-32 rounded" />
            </div>
          )}
          {view === 'providers' ? (
            <div className="flex items-center gap-2">
              <Skeleton tone="dark" className="h-9 w-36 rounded-xl" />
              <Skeleton tone="dark" className="size-9 rounded-xl" />
            </div>
          ) : (
            <Skeleton tone="dark" className="size-9 rounded-lg" />
          )}
        </div>

        {view === 'providers' ? (
          <>
            <div className="divide-y divide-white/[.06] rounded-2xl border border-white/[.08] bg-[#121212]">
              <ProviderRow />
              <ProviderRow />
              <ProviderRow />
              <div className="flex h-11 items-center justify-center">
                <Skeleton tone="dark" className="size-4 rounded" />
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#141414]">
              <AccordionRow />
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#141414]">
              <AccordionRow />
            </div>
          </>
        ) : view === 'orchestration' ? (
          <OrchestrationSkeleton />
        ) : (
          <>
            <div className={`${panel} space-y-3 p-4 sm:p-5`}>
              <Skeleton tone="dark" className="h-3 w-16 rounded" />
              <Skeleton tone="dark" className="h-10 w-full rounded-xl" />
            </div>
            <div className={`${panel} p-5`}>
              <Skeleton tone="dark" className="h-3.5 w-3.5 rounded" />
              <div className="mt-6 flex items-center gap-4 overflow-hidden pb-4">
                {[0, 1, 2].map(id => (
                  <div key={id} className="flex w-28 shrink-0 flex-col items-center">
                    <Skeleton tone="dark" className="size-14 rounded-full" />
                    <Skeleton tone="dark" className="mt-4 h-2.5 w-14 rounded" />
                    <Skeleton tone="dark" className="mt-1.5 h-3 w-20 rounded" />
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Skeleton tone="dark" className="h-3 w-16 rounded" />
              {[0, 1].map(id => (
                <div key={id} className={`${panel} flex items-center justify-between gap-3 p-3`}>
                  <div className="flex min-w-0 items-center gap-3">
                    <Skeleton tone="dark" className="size-5 shrink-0 rounded" />
                    <div className="space-y-1.5">
                      <Skeleton tone="dark" className="h-3 w-28 rounded" />
                      <Skeleton tone="dark" className="h-2.5 w-20 rounded" />
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Skeleton tone="dark" className="size-8 rounded-lg" />
                    <Skeleton tone="dark" className="size-8 rounded-lg" />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
