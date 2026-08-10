'use client';

import { useState, useEffect } from 'react';
import { Shell } from '@/components/layout/Shell';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  db,
  DEFAULT_SYNTHESIZER_ID,
  ensureDefaultPersonaGroups,
  ensureOfficialPersonasSynced,
  formatPersonaOptionLabel,
} from '@/lib/db';
import type { PersonaGroup } from '@/types';
import { Users, Plus, Play, Edit2, Trash2, Copy, Search, HelpCircle } from 'lucide-react';
import Link from 'next/link';
import { RosterTemplateSelector } from '@/components/personas/RosterTemplateSelector';

/* Hallmark · genre: editorial · macrostructure: 14-narrative-workflow · theme: studio · nav: N1b */

export default function PersonaGroupsPage() {
  const groups = useLiveQuery(() => db.groups.toArray()) || [];
  const personas = useLiveQuery(() => db.personas.toArray()) || [];

  // Overview Grid Search & Sort State
  const [groupSearch, setGroupSearch] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'date' | 'count'>('date');

  const filteredAndSortedGroups = groups
    .filter(
      (g) =>
        g.name.toLowerCase().includes(groupSearch.toLowerCase()) ||
        g.description.toLowerCase().includes(groupSearch.toLowerCase()),
    )
    .sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'count') return (b.personaIds?.length || 0) - (a.personaIds?.length || 0);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  const [showForm, setShowForm] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedPersonaIds, setSelectedPersonaIds] = useState<string[]>([]);
  const [chairmanId, setChairmanId] = useState<string>('');
  const [skepticId, setSkepticId] = useState<string>('');
  const [synthesizerId, setSynthesizerId] = useState<string>('');
  const [candidateSearch, setCandidateSearch] = useState('');

  // Quick Dilemma Launcher Modal State
  const [launchingGroup, setLaunchingGroup] = useState<PersonaGroup | null>(null);
  const [dilemmaTopic, setDilemmaTopic] = useState('');

  useEffect(() => {
    void ensureOfficialPersonasSynced().then(() => ensureDefaultPersonaGroups());
  }, []);

  useEffect(() => {
    if (showForm && !synthesizerId && personas.length > 0) {
      const defaultSynthSetting =
        (typeof window !== 'undefined'
          ? localStorage.getItem('framework-engine:default-synthesizer-id')
          : null) || DEFAULT_SYNTHESIZER_ID;
      const targetSynth =
        personas.find(
          (p) =>
            p.id === defaultSynthSetting ||
            p.id === DEFAULT_SYNTHESIZER_ID ||
            p.name.toLowerCase().includes('neural judge'),
        )?.id || DEFAULT_SYNTHESIZER_ID;
      setSynthesizerId(targetSynth);
    }
  }, [showForm, synthesizerId, personas]);

  const filteredCandidates = personas.filter(
    (p) =>
      p.name.toLowerCase().includes(candidateSearch.toLowerCase()) ||
      p.role.toLowerCase().includes(candidateSearch.toLowerCase()),
  );

  const handleOpenForm = (group?: PersonaGroup) => {
    if (group) {
      setEditingGroupId(group.id);
      setGroupName(group.name);
      setGroupDesc(group.description);
      setSelectedPersonaIds(group.personaIds || []);
      setChairmanId(group.chairmanPersonaId || group.personaIds?.[0] || '');
      setSkepticId(group.skepticPersonaId || group.personaIds?.[1] || '');
      setSynthesizerId(group.synthesizerPersonaId || group.personaIds?.[0] || '');
    } else {
      const defaultSynth =
        (typeof window !== 'undefined'
          ? localStorage.getItem('framework-engine:default-synthesizer-id')
          : null) || DEFAULT_SYNTHESIZER_ID;
      setEditingGroupId(null);
      setGroupName('');
      setGroupDesc('');
      setSelectedPersonaIds([]);
      setChairmanId('');
      setSkepticId('');
      setSynthesizerId(defaultSynth);
    }
    setShowForm(true);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim() || selectedPersonaIds.length === 0) return;

    if (editingGroupId) {
      await db.groups.update(editingGroupId, {
        name: groupName.trim(),
        description: groupDesc.trim(),
        personaIds: selectedPersonaIds,
        chairmanPersonaId: chairmanId || undefined,
        skepticPersonaId: skepticId || undefined,
        synthesizerPersonaId: synthesizerId || selectedPersonaIds[0],
      });
    } else {
      const newGroup: PersonaGroup = {
        id: 'group-' + Date.now(),
        name: groupName.trim(),
        description: groupDesc.trim(),
        personaIds: selectedPersonaIds,
        chairmanPersonaId: chairmanId || undefined,
        skepticPersonaId: skepticId || undefined,
        synthesizerPersonaId: synthesizerId || selectedPersonaIds[0],
        createdAt: Date.now(),
      };
      await db.groups.add(newGroup);
    }

    setShowForm(false);
  };

  const handleDuplicate = async (group: PersonaGroup) => {
    const dup: PersonaGroup = {
      id: 'group-' + Date.now(),
      name: `${group.name} (Copy)`,
      description: group.description,
      personaIds: [...group.personaIds],
      synthesizerPersonaId: group.synthesizerPersonaId,
      createdAt: Date.now(),
    };
    await db.groups.add(dup);
  };

  const handleDelete = async (id: string, name: string) => {
    if (confirm(`Delete roster group "${name}"?`)) {
      await db.groups.delete(id);
    }
  };

  const togglePersonaSelect = (id: string) => {
    if (selectedPersonaIds.includes(id)) {
      const next = selectedPersonaIds.filter((pId) => pId !== id);
      setSelectedPersonaIds(next);
      if (synthesizerId === id) {
        const defaultSynth =
          (typeof window !== 'undefined'
            ? localStorage.getItem('framework-engine:default-synthesizer-id')
            : null) || DEFAULT_SYNTHESIZER_ID;
        setSynthesizerId(defaultSynth);
      }
    } else {
      const next = [...selectedPersonaIds, id];
      setSelectedPersonaIds(next);
      if (!synthesizerId) {
        const defaultSynth =
          (typeof window !== 'undefined'
            ? localStorage.getItem('framework-engine:default-synthesizer-id')
            : null) || DEFAULT_SYNTHESIZER_ID;
        setSynthesizerId(defaultSynth);
      }
    }
  };

  return (
    <Shell>
      <div className="mx-auto max-w-7xl space-y-10 p-6 md:p-12">
        {/* Header Bar (N1b) */}
        <header className="flex flex-col justify-between gap-6 border-b border-[var(--color-border-hairline)] pb-6 md:flex-row md:items-end">
          <div className="space-y-1">
            <h1 className="font-display text-4xl font-normal text-[var(--color-ink)]">
              Persona Groups & Rosters
            </h1>
            <p className="font-mono text-xs uppercase tracking-widest text-[var(--color-ink-muted)]">
              Debate Panel Configurations • {groups.length} Active Rosters
            </p>
          </div>

          <button
            onClick={() => handleOpenForm()}
            className="btn-hallmark gap-1.5 bg-[var(--color-accent)] text-xs text-white hover:bg-[var(--color-accent-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--color-focus)]"
          >
            <Plus className="h-3.5 w-3.5" /> Create Custom Roster Panel
          </button>
        </header>

        {/* Curated Roster Template Selector Section */}
        <RosterTemplateSelector />

        {/* Saved Roster Panels Grid */}
        <div className="space-y-6 border-t border-[var(--color-border-hairline)] pt-4">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <h2 className="font-display text-2xl text-[var(--color-ink)]">Saved Roster Panels</h2>

            {/* Search and Sort Toolbar */}
            <div className="flex items-center gap-3">
              <div className="relative flex-1 sm:w-64">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-ink-muted)]" />
                <input
                  type="text"
                  value={groupSearch}
                  onChange={(e) => setGroupSearch(e.target.value)}
                  placeholder="Filter groups..."
                  aria-label="Filter groups"
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] py-1.5 pl-8 pr-3 font-mono text-xs text-[var(--color-ink)] focus:border-[var(--color-accent)] focus:outline-none"
                />
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                aria-label="Sort groups"
                className="cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] px-3 py-1.5 font-mono text-xs text-[var(--color-ink)] focus:outline-none"
              >
                <option value="date">Sort: Recent</option>
                <option value="name">Sort: Name (A-Z)</option>
                <option value="count">Sort: Member Count</option>
              </select>
            </div>
          </div>

          {groups.length === 0 ? (
            <div className="space-y-3 rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] p-12 text-center">
              <div className="font-display text-xl text-[var(--color-ink)]">
                No saved roster panels
              </div>
              <p className="mx-auto max-w-sm text-xs text-[var(--color-ink-muted)]">
                Create a custom debater roster or click a template preset above to get started.
              </p>
            </div>
          ) : filteredAndSortedGroups.length === 0 ? (
            <div className="space-y-3 rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] p-12 text-center">
              <div className="font-display text-xl text-[var(--color-ink)]">
                No matching groups found
              </div>
              <p className="mx-auto max-w-sm text-xs text-[var(--color-ink-muted)]">
                No persona groups match &quot;{groupSearch}&quot;. Try clearing your filter.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredAndSortedGroups.map((group) => {
                const groupPersonas = personas.filter((p) => group.personaIds?.includes(p.id));
                const synth = personas.find((p) => p.id === group.synthesizerPersonaId);

                return (
                  <div
                    key={group.id}
                    className="group flex flex-col justify-between space-y-6 rounded-[var(--radius-md)] border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] p-6 transition-all hover:border-[var(--color-border)]"
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-display text-lg text-[var(--color-ink)]">
                            {group.name}
                          </h3>
                          <div className="font-mono text-xs text-[var(--color-ink-muted)]">
                            {groupPersonas.length} Debater Personas
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleDuplicate(group)}
                            aria-label={`Duplicate ${group.name}`}
                            className="rounded p-1 text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] focus:outline-none"
                            title="Duplicate Roster"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleOpenForm(group)}
                            aria-label={`Edit ${group.name}`}
                            className="rounded p-1 text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] focus:outline-none"
                            title="Edit Roster"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(group.id, group.name)}
                            aria-label={`Delete ${group.name}`}
                            className="rounded p-1 text-[var(--color-ink-muted)] hover:text-[var(--color-error)] focus:outline-none"
                            title="Delete Roster"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <p className="line-clamp-2 text-xs leading-relaxed text-[var(--color-ink-muted)]">
                        {group.description}
                      </p>

                      {/* Member Avatars & Roles */}
                      <div className="space-y-1.5 pt-2">
                        <div className="font-mono text-[10px] uppercase text-[var(--color-ink-muted)]">
                          Roster Members:
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {groupPersonas.map((p) => {
                            const isChairman = group.chairmanPersonaId === p.id;
                            const isSkeptic = group.skepticPersonaId === p.id;
                            return (
                              <span
                                key={p.id}
                                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs ${
                                  isChairman
                                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                                    : isSkeptic
                                      ? 'border-purple-500/30 bg-purple-500/10 text-purple-300'
                                      : 'border-[var(--color-border-hairline)] bg-[var(--color-paper)] text-[var(--color-ink)]'
                                }`}
                              >
                                <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-accent)]" />
                                {isChairman ? '👑 ' : isSkeptic ? '⚡ ' : ''}
                                {p.name}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      {synth && (
                        <div className="pt-1 font-mono text-xs text-[var(--color-ink-muted)]">
                          Synthesizer:{' '}
                          <span className="font-semibold text-[var(--color-accent)]">
                            {synth.name}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex justify-end border-t border-[var(--color-border-hairline)] pt-4">
                      <button
                        onClick={() => setLaunchingGroup(group)}
                        className="btn-hallmark gap-1.5 bg-[var(--color-accent)] text-xs text-white hover:bg-[var(--color-accent-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--color-focus)]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" /> Launch Council Debate
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Quick Dilemma Topic Launcher Modal */}
        {launchingGroup && (
          <div className="backdrop-blur-xs fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-lg space-y-4 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-paper)] p-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-[var(--color-border-hairline)] pb-3">
                <h3 className="font-display text-xl text-[var(--color-ink)]">
                  Launch Debate: {launchingGroup.name}
                </h3>
                <button
                  onClick={() => setLaunchingGroup(null)}
                  className="text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
                >
                  ✕
                </button>
              </div>

              <p className="text-xs text-[var(--color-ink-muted)]">
                Enter an initial dilemma topic or scenario prompt for the debaters to analyze.
              </p>

              <textarea
                value={dilemmaTopic}
                onChange={(e) => setDilemmaTopic(e.target.value)}
                placeholder="e.g. Should we pivot our core infrastructure to a local-first BYOK model?"
                rows={4}
                className="font-body w-full rounded border border-[var(--color-border)] bg-[var(--color-paper-2)] p-3 text-xs text-[var(--color-ink)] focus:border-[var(--color-focus)] focus:outline-none"
              />

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setLaunchingGroup(null)}
                  className="btn-hallmark bg-[var(--color-paper-2)] text-xs"
                >
                  Cancel
                </button>
                <Link
                  href={`/chat/council/new?group=${launchingGroup.id}${dilemmaTopic ? `&topic=${encodeURIComponent(dilemmaTopic)}` : ''}`}
                  onClick={() => setLaunchingGroup(null)}
                  className="btn-hallmark bg-[var(--color-accent)] text-xs text-white hover:bg-[var(--color-accent-hover)]"
                >
                  Start Debate Session
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* 4-Phase Roster Construction Form Modal */}
        {showForm && (
          <div className="backdrop-blur-xs fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="max-h-[90vh] w-full max-w-2xl space-y-6 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-paper)] p-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-[var(--color-border-hairline)] pb-3">
                <h3 className="font-display text-xl text-[var(--color-ink)]">
                  {editingGroupId ? 'Edit Roster Group' : 'Construct New Roster Panel'}
                </h3>
                <button
                  onClick={() => setShowForm(false)}
                  className="text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveGroup} className="space-y-6">
                {/* Phase 1.0: Group Identity */}
                <div className="space-y-3">
                  <h4 className="font-mono text-xs uppercase tracking-widest text-[var(--color-ink-muted)]">
                    Phase 1.0 — Panel Identity
                  </h4>
                  <input
                    type="text"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="Roster Group Name (e.g. Executive Board)"
                    required
                    className="font-display w-full rounded border border-[var(--color-border)] bg-[var(--color-paper-2)] px-3 py-2 text-lg text-xs text-[var(--color-ink)] focus:border-[var(--color-focus)] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={groupDesc}
                    onChange={(e) => setGroupDesc(e.target.value)}
                    placeholder="Brief description of panel purpose..."
                    className="w-full rounded border border-[var(--color-border)] bg-[var(--color-paper-2)] px-3 py-2 text-xs text-[var(--color-ink)] focus:border-[var(--color-focus)] focus:outline-none"
                  />
                </div>

                {/* Phase 2.0: Member Selection */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-mono text-xs uppercase tracking-widest text-[var(--color-ink-muted)]">
                      Phase 2.0 — Debater Selection ({selectedPersonaIds.length} Selected)
                    </h4>
                    <div className="relative w-48">
                      <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-ink-muted)]" />
                      <input
                        type="text"
                        value={candidateSearch}
                        onChange={(e) => setCandidateSearch(e.target.value)}
                        placeholder="Search personas..."
                        className="w-full rounded border border-[var(--color-border)] bg-[var(--color-paper-2)] py-1 pl-7 pr-2 text-[10px] text-[var(--color-ink)]"
                      />
                    </div>
                  </div>

                  <div className="grid max-h-48 grid-cols-1 gap-2 overflow-y-auto rounded border border-[var(--color-border)] bg-[var(--color-paper-2)] p-2 md:grid-cols-2">
                    {filteredCandidates.map((p) => {
                      const isSelected = selectedPersonaIds.includes(p.id);
                      return (
                        <div
                          key={p.id}
                          onClick={() => togglePersonaSelect(p.id)}
                          className={`flex cursor-pointer items-center justify-between rounded p-2 text-xs transition-colors ${
                            isSelected
                              ? 'border border-[var(--color-accent)] bg-[var(--color-accent-subtle)] font-semibold text-[var(--color-ink)]'
                              : 'border border-[var(--color-border-hairline)] bg-[var(--color-paper)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                          }`}
                        >
                          <div className="truncate">
                            <div>{p.name}</div>
                            <div className="font-mono text-[10px] text-[var(--color-ink-muted)]">
                              {p.role}
                            </div>
                          </div>
                          <span className="font-mono text-xs">{isSelected ? '✓' : '+'}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Phase 3.0: Council Member Roles & Synthesizer */}
                {selectedPersonaIds.length > 0 && (
                  <div className="space-y-4 border-t border-[var(--color-border-hairline)] pt-2">
                    <h4 className="font-mono text-xs uppercase tracking-widest text-[var(--color-ink-muted)]">
                      Phase 3.0 — Council Member Role Assignments
                    </h4>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {/* Chairman / Opener */}
                      <div className="space-y-1.5">
                        <label className="block font-mono text-xs text-[var(--color-ink-muted)]">
                          👑 Chairman / Discussion Opener
                        </label>
                        <select
                          value={chairmanId}
                          onChange={(e) => setChairmanId(e.target.value)}
                          className="w-full rounded border border-[var(--color-border)] bg-[var(--color-paper-2)] px-3 py-1.5 font-mono text-xs text-[var(--color-ink)] focus:border-[var(--color-focus)] focus:outline-none"
                        >
                          <option value="">-- Auto-assign (First Member) --</option>
                          {personas
                            .filter((p) => selectedPersonaIds.includes(p.id))
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                👑 {p.name} ({p.role})
                              </option>
                            ))}
                        </select>
                      </div>

                      {/* Skeptic / Challenger */}
                      <div className="space-y-1.5">
                        <label className="block font-mono text-xs text-[var(--color-ink-muted)]">
                          ⚡ Skeptic / Critical Challenger
                        </label>
                        <select
                          value={skepticId}
                          onChange={(e) => setSkepticId(e.target.value)}
                          className="w-full rounded border border-[var(--color-border)] bg-[var(--color-paper-2)] px-3 py-1.5 font-mono text-xs text-[var(--color-ink)] focus:border-[var(--color-focus)] focus:outline-none"
                        >
                          <option value="">-- None / Optional --</option>
                          {personas
                            .filter((p) => selectedPersonaIds.includes(p.id))
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                ⚡ {p.name} ({p.role})
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    {/* Synthesizer Selection */}
                    <div className="space-y-1.5">
                      <label className="block font-mono text-xs text-[var(--color-ink-muted)]">
                        ⚖️ Synthesizer / Final Verdict Judge
                      </label>
                      <select
                        value={synthesizerId}
                        onChange={(e) => setSynthesizerId(e.target.value)}
                        className="w-full rounded border border-[var(--color-border)] bg-[var(--color-paper-2)] px-3 py-2 font-mono text-xs text-[var(--color-ink)] focus:border-[var(--color-focus)] focus:outline-none"
                      >
                        <option value="" disabled>
                          -- Select Council Synthesizer / Judge --
                        </option>

                        {/* Designated Default Judge */}
                        <optgroup label="⚖️ Default / Designated Judge">
                          {personas.filter(
                            (p) =>
                              p.id === DEFAULT_SYNTHESIZER_ID ||
                              p.name.toLowerCase().includes('neural judge') ||
                              p.name.toLowerCase().includes('synthesizer') ||
                              p.role.toLowerCase().includes('synthesizer') ||
                              p.role.toLowerCase().includes('adjudicator'),
                          ).length > 0 ? (
                            personas
                              .filter(
                                (p) =>
                                  p.id === DEFAULT_SYNTHESIZER_ID ||
                                  p.name.toLowerCase().includes('neural judge') ||
                                  p.name.toLowerCase().includes('synthesizer') ||
                                  p.role.toLowerCase().includes('synthesizer') ||
                                  p.role.toLowerCase().includes('adjudicator'),
                              )
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {formatPersonaOptionLabel(p, '⚖️ ')}
                                </option>
                              ))
                          ) : (
                            <option value={DEFAULT_SYNTHESIZER_ID}>
                              ⚖️ Neural Judge (Council Synthesizer)
                            </option>
                          )}
                        </optgroup>

                        {/* Active Panel Debaters */}
                        <optgroup label="👥 Active Panel Debaters">
                          {personas
                            .filter(
                              (p) =>
                                selectedPersonaIds.includes(p.id) &&
                                !(
                                  p.id === DEFAULT_SYNTHESIZER_ID ||
                                  p.name.toLowerCase().includes('neural judge') ||
                                  p.name.toLowerCase().includes('synthesizer') ||
                                  p.role.toLowerCase().includes('synthesizer') ||
                                  p.role.toLowerCase().includes('adjudicator')
                                ),
                            )
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {formatPersonaOptionLabel(p, '👥 ')}
                              </option>
                            ))}
                        </optgroup>

                        {/* All Other Library Personas */}
                        <optgroup label="📚 Other Library Personas">
                          {personas
                            .filter(
                              (p) =>
                                !selectedPersonaIds.includes(p.id) &&
                                !(
                                  p.id === DEFAULT_SYNTHESIZER_ID ||
                                  p.name.toLowerCase().includes('neural judge') ||
                                  p.name.toLowerCase().includes('synthesizer') ||
                                  p.role.toLowerCase().includes('synthesizer') ||
                                  p.role.toLowerCase().includes('adjudicator')
                                ),
                            )
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {formatPersonaOptionLabel(p, p.isSystem ? '⚡ ' : '🎨 ')}
                              </option>
                            ))}
                        </optgroup>
                      </select>
                    </div>
                  </div>
                )}

                {/* Save Actions */}
                <div className="flex justify-end gap-2 border-t border-[var(--color-border-hairline)] pt-2">
                  <button
                    type="button"
                    onClick={() => setShowForm(false)}
                    className="btn-hallmark bg-[var(--color-paper-2)] text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!groupName.trim() || selectedPersonaIds.length === 0}
                    className="btn-hallmark bg-[var(--color-accent)] text-xs text-white hover:bg-[var(--color-accent-hover)] disabled:opacity-40"
                  >
                    {editingGroupId ? 'Update Roster' : 'Save Roster Panel'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </Shell>
  );
}
