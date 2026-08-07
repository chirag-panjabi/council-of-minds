'use client';

import { useState, useEffect } from 'react';
import { Shell } from '@/components/layout/Shell';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { deleteChatWithDependents } from '@/lib/db/chatLifecycle';
import type { Persona } from '@/types';
import Link from 'next/link';
import {
  Users,
  MessageSquare,
  ArrowRight,
  Search,
  Plus,
  Trash2,
  Brain,
  Sparkles,
  HelpCircle,
} from 'lucide-react';
import { PersonaSelectorModal } from '@/components/personas/PersonaSelectorModal';
import { QuickstartTourModal } from '@/components/onboarding/QuickstartTourModal';
import { useRouter } from 'next/navigation';

/* Hallmark · genre: editorial · macrostructure: 01-bento · theme: studio · nav: N1 · footer: Ft1 */

export default function DashboardPage() {
  const router = useRouter();
  const personas = useLiveQuery(() => db.personas.filter((p) => !p.isArchived).toArray()) || [];
  const groups = useLiveQuery(() => db.groups.toArray()) || [];
  const recentChats =
    useLiveQuery(() => db.chats.orderBy('updatedAt').reverse().limit(5).toArray()) || [];

  const [personaSearch, setPersonaSearch] = useState('');
  const [isSelectorOpen, setIsSelectorOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const hasSeenTour = localStorage.getItem('framework-engine:has_seen_quickstart_tour');
      if (!hasSeenTour) {
        setIsTourOpen(true);
      }
    }
  }, []);

  const filteredPersonas = personas.filter(
    (p) =>
      p.name.toLowerCase().includes(personaSearch.toLowerCase()) ||
      p.role.toLowerCase().includes(personaSearch.toLowerCase()),
  );

  const handleSelectPersonaForChat = (persona: Persona) => {
    router.push(`/chat/1-on-1/new?persona=${persona.id}`);
  };

  const handleDeleteSession = async (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    e.preventDefault();
    if (confirm('Delete this chat session permanently?')) {
      await deleteChatWithDependents(sessionId);
    }
  };

  return (
    <Shell>
      <div className="mx-auto max-w-7xl space-y-10 p-6 md:p-12">
        {/* Persona Selector Modal triggered by + New Chat */}
        <PersonaSelectorModal
          isOpen={isSelectorOpen}
          onClose={() => setIsSelectorOpen(false)}
          mode="single"
          title="Select Persona to Start 1-on-1 Chat"
          onSelectPersona={handleSelectPersonaForChat}
        />

        {/* Quickstart Tour Overlay */}
        <QuickstartTourModal isOpen={isTourOpen} onClose={() => setIsTourOpen(false)} />

        {/* Masthead Header (N1) */}
        <header className="flex flex-col justify-between gap-4 border-b border-[var(--color-border-hairline)] pb-6 md:flex-row md:items-end">
          <div className="space-y-2">
            <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-[var(--color-ink-muted)]">
              <span className="inline-block h-2 w-2 rounded-full bg-[var(--color-accent)]" />
              Workspace Orientation • Sovereign Local Engine
            </div>
            <h1 className="font-display text-4xl font-normal tracking-tight text-[var(--color-ink)] md:text-5xl">
              Council of Minds
            </h1>
            <p className="font-body max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
              Multi-persona cognitive framework for structured decision synthesis, dialectic debate,
              and analytical 1-on-1 dialogue.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsTourOpen(true)}
            className="btn-hallmark shrink-0 gap-1.5 self-start text-xs focus:outline-none md:self-auto"
          >
            <HelpCircle className="h-4 w-4 text-[var(--color-accent)]" /> Quickstart Tour
          </button>
        </header>

        {/* Primary Launch Shortcuts Banner (§5.5) */}
        <section
          aria-label="Primary Launch Shortcuts"
          className="grid grid-cols-1 gap-4 md:grid-cols-3"
        >
          <Link
            href="/chat/council/new"
            className="group flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] p-5 transition-all hover:border-[var(--color-accent)]"
          >
            <div className="flex items-center gap-3.5">
              <div className="border-[var(--color-accent)]/30 flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border bg-[var(--color-accent-subtle)] text-[var(--color-accent)] transition-transform group-hover:scale-105">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <div className="font-display flex items-center gap-1.5 text-base text-[var(--color-ink)]">
                  Start Council Debate
                </div>
                <div className="font-mono text-xs text-[var(--color-ink-muted)]">
                  Multi-persona dialectic panel
                </div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-[var(--color-ink-muted)] transition-all group-hover:translate-x-1 group-hover:text-[var(--color-accent)]" />
          </Link>

          <button
            onClick={() => setIsSelectorOpen(true)}
            className="group flex cursor-pointer items-center justify-between rounded-[var(--radius-md)] border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] p-5 text-left transition-all hover:border-[var(--color-accent)] focus:outline-none"
          >
            <div className="flex items-center gap-3.5">
              <div className="border-[var(--color-accent)]/30 flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border bg-[var(--color-accent-subtle)] text-[var(--color-accent)] transition-transform group-hover:scale-105">
                <MessageSquare className="h-5 w-5" />
              </div>
              <div>
                <div className="font-display flex items-center gap-1.5 text-base text-[var(--color-ink)]">
                  Start 1-on-1 Dialogue
                </div>
                <div className="font-mono text-xs text-[var(--color-ink-muted)]">
                  Direct analytical session
                </div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-[var(--color-ink-muted)] transition-all group-hover:translate-x-1 group-hover:text-[var(--color-accent)]" />
          </button>

          <Link
            href="/personas"
            className="group flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] p-5 transition-all hover:border-[var(--color-accent)]"
          >
            <div className="flex items-center gap-3.5">
              <div className="border-[var(--color-accent)]/30 flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border bg-[var(--color-accent-subtle)] text-[var(--color-accent)] transition-transform group-hover:scale-105">
                <Brain className="h-5 w-5" />
              </div>
              <div>
                <div className="font-display flex items-center gap-1.5 text-base text-[var(--color-ink)]">
                  Persona Library
                </div>
                <div className="font-mono text-xs text-[var(--color-ink-muted)]">
                  Browse &amp; configure personas
                </div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-[var(--color-ink-muted)] transition-all group-hover:translate-x-1 group-hover:text-[var(--color-accent)]" />
          </Link>
        </section>

        {/* Bento Grid Layout (Macrostructure 01) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Bento Tile 1: Saved Persona Groups (Rosters) */}
          <div className="group flex flex-col justify-between space-y-6 rounded-[var(--radius-md)] border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] p-6 transition-all hover:border-[var(--color-border)] lg:col-span-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--color-ink-muted)]">
                  <Users className="h-4 w-4 text-[var(--color-accent)]" /> Saved Roster Panels
                </div>
                <Link
                  href="/personas/groups"
                  className="flex items-center gap-1 font-mono text-xs text-[var(--color-accent)] hover:underline"
                >
                  Manage Groups <ArrowRight className="h-3 w-3" />
                </Link>
              </div>

              {groups.length === 0 ? (
                <div className="space-y-3 rounded-[var(--radius-sm)] border border-dashed border-[var(--color-border)] py-8 text-center">
                  <p className="text-xs text-[var(--color-ink-muted)]">
                    No persona rosters configured yet.
                  </p>
                  <Link
                    href="/personas/groups"
                    className="btn-hallmark inline-flex items-center gap-1 bg-[var(--color-accent)] text-xs text-white"
                  >
                    + Create Roster Group
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {groups.slice(0, 4).map((g) => (
                    <Link
                      key={g.id}
                      href={`/chat/council/new?group=${g.id}`}
                      className="block space-y-2 rounded-[var(--radius-sm)] border border-[var(--color-border-hairline)] bg-[var(--color-paper)] p-4 transition-all hover:border-[var(--color-accent)]"
                    >
                      <div className="font-display flex items-center justify-between text-base text-[var(--color-ink)]">
                        <span>{g.name}</span>
                        <span className="rounded bg-[var(--color-paper-2)] px-2 py-0.5 font-mono text-[10px] text-[var(--color-ink-muted)]">
                          {g.personaIds?.length || 0} Members
                        </span>
                      </div>
                      <p className="line-clamp-2 text-xs text-[var(--color-ink-muted)]">
                        {g.description}
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Bento Tile 2: 1-on-1 Quick Start */}
          <div className="space-y-4 rounded-[var(--radius-md)] border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] p-6 lg:col-span-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--color-ink-muted)]">
                <MessageSquare className="h-4 w-4 text-[var(--color-accent)]" /> 1-on-1 Persona
                Quick-Start
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsSelectorOpen(true)}
                  className="btn-hallmark gap-1 bg-[var(--color-accent)] py-1 text-xs text-white hover:bg-[var(--color-accent-hover)] focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)]"
                >
                  <Plus className="h-3.5 w-3.5" /> New 1-on-1 Chat
                </button>
                <Link
                  href="/personas"
                  className="font-mono text-xs text-[var(--color-accent)] hover:underline"
                >
                  All ({personas.length})
                </Link>
              </div>
            </div>

            {/* Quick Filter Bar */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-ink-muted)]" />
              <input
                type="text"
                value={personaSearch}
                onChange={(e) => setPersonaSearch(e.target.value)}
                placeholder="Filter personas by name or role..."
                className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-paper)] py-1.5 pl-8 pr-3 text-xs text-[var(--color-ink)] focus:border-[var(--color-focus)] focus:outline-none"
              />
            </div>

            <div className="grid max-h-56 grid-cols-1 gap-3 overflow-y-auto md:grid-cols-2">
              {filteredPersonas.slice(0, 6).map((p) => (
                <Link
                  key={p.id}
                  href={`/chat/1-on-1/new?persona=${p.id}`}
                  className="group flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--color-border-hairline)] bg-[var(--color-paper)] p-3 transition-all hover:border-[var(--color-accent)]"
                >
                  <div>
                    <div className="font-display text-sm text-[var(--color-ink)]">{p.name}</div>
                    <div className="font-mono text-[10px] text-[var(--color-ink-muted)]">
                      {p.role}
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-[var(--color-ink-muted)] transition-all group-hover:translate-x-0.5 group-hover:text-[var(--color-accent)]" />
                </Link>
              ))}
            </div>
          </div>

          {/* Bento Tile 4: Recent Sessions List with Delete Shortcut */}
          <div className="space-y-4 rounded-[var(--radius-md)] border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] p-6">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs uppercase tracking-wider text-[var(--color-ink-muted)]">
                Recent Sessions
              </span>
              <span className="font-mono text-[10px] text-[var(--color-ink-muted)]">
                {recentChats.length} Active
              </span>
            </div>

            {recentChats.length === 0 ? (
              <div className="py-8 text-center font-mono text-xs text-[var(--color-ink-muted)]">
                No recent chat sessions.
              </div>
            ) : (
              <div className="space-y-2">
                {recentChats.map((c) => (
                  <div
                    key={c.id}
                    className="group flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--color-border-hairline)] bg-[var(--color-paper)] p-3 transition-all hover:border-[var(--color-border)]"
                  >
                    <Link
                      href={c.type === 'council' ? `/chat/council/${c.id}` : `/chat/1-on-1/${c.id}`}
                      className="min-w-0 flex-1 pr-2"
                    >
                      <div className="font-display truncate text-sm text-[var(--color-ink)]">
                        {c.title}
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[10px] text-[var(--color-ink-muted)]">
                        <span className="uppercase">{c.type}</span> •{' '}
                        {new Date(c.updatedAt).toLocaleDateString()}
                      </div>
                    </Link>

                    <button
                      onClick={(e) => handleDeleteSession(e, c.id)}
                      aria-label={`Delete chat session ${c.title}`}
                      className="rounded p-1 text-[var(--color-ink-muted)] opacity-0 transition-opacity hover:text-[var(--color-error)] focus:outline-none focus:ring-1 focus:ring-[var(--color-error)] group-hover:opacity-100"
                      title="Delete Session"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Masthead Footer (Ft1) */}
        <footer className="flex flex-col items-center justify-between gap-4 border-t border-[var(--color-border-hairline)] pt-8 font-mono text-xs text-[var(--color-ink-muted)] md:flex-row">
          <div>Council of Minds • Open Source BYOK Edition</div>
          <div className="flex items-center gap-6">
            <Link href="/privacy" className="underline hover:text-[var(--color-ink)]">
              Privacy Memo
            </Link>
            <Link href="/settings" className="underline hover:text-[var(--color-ink)]">
              Settings & Keys
            </Link>
          </div>
        </footer>
      </div>
    </Shell>
  );
}
