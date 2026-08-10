'use client';

import { useState } from 'react';
import { ensureDefaultPersonaGroups } from '@/lib/db';
import { DEFAULT_PERSONA_GROUPS, type DefaultPersonaGroupDefinition } from '@/lib/db/defaultGroups';
import { Sparkles, Users, ArrowRight, Check } from 'lucide-react';
import { useRouter } from 'next/navigation';

/* Hallmark · genre: editorial · theme: studio · spec: spec_persona_groups.md */

export function RosterTemplateSelector() {
  const router = useRouter();
  const [createdTemplateId, setCreatedTemplateId] = useState<string | null>(null);

  const handleUseTemplate = async (tmpl: DefaultPersonaGroupDefinition) => {
    await ensureDefaultPersonaGroups();
    setCreatedTemplateId(tmpl.id);
    setTimeout(() => {
      router.push(`/chat/council/new?group=${tmpl.id}`);
    }, 600);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display flex items-center gap-2 text-xl text-[var(--color-ink)]">
          <Sparkles className="h-5 w-5 text-[var(--color-accent)]" /> Curated Roster Templates
        </h2>
        <span className="font-mono text-xs text-[var(--color-ink-muted)]">1-Click Launch</span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {DEFAULT_PERSONA_GROUPS.map((tmpl) => {
          const isJustCreated = createdTemplateId === tmpl.id;
          return (
            <div
              key={tmpl.id}
              onClick={() => handleUseTemplate(tmpl)}
              className={`group flex cursor-pointer flex-col justify-between space-y-4 rounded-[var(--radius-md)] border p-5 transition-all ${
                isJustCreated
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent-subtle)]'
                  : 'border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] hover:border-[var(--color-accent)] hover:bg-[var(--color-paper)]'
              }`}
            >
              <div className="space-y-2">
                <div className="font-display flex items-center justify-between text-lg text-[var(--color-ink)]">
                  <span>{tmpl.name}</span>
                  {isJustCreated ? (
                    <span className="flex items-center gap-1 font-mono text-xs text-emerald-600">
                      <Check className="h-4 w-4" /> Launching...
                    </span>
                  ) : (
                    <Users className="h-4 w-4 text-[var(--color-accent)] opacity-60 transition-opacity group-hover:opacity-100" />
                  )}
                </div>
                <p className="text-xs leading-relaxed text-[var(--color-ink-muted)]">
                  {tmpl.description}
                </p>
              </div>

              <div className="space-y-2 border-t border-[var(--color-border-hairline)] pt-2">
                <div className="flex flex-wrap gap-1.5">
                  {tmpl.roles.map((r) => (
                    <span
                      key={r}
                      className="rounded border border-[var(--color-border-hairline)] bg-[var(--color-paper)] px-2 py-0.5 font-mono text-[10px] text-[var(--color-ink-muted)]"
                    >
                      {r}
                    </span>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-1 font-mono text-xs text-[var(--color-accent)] group-hover:underline">
                  <span>Launch Council Debate</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
