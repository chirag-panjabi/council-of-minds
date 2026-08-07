'use client';

import { useState } from 'react';
import {
  X,
  Database,
  AlertTriangle,
  CheckCircle,
  FileText,
  Users,
  MessageSquare,
} from 'lucide-react';

/* Hallmark · genre: editorial · macrostructure: 08-modal · theme: studio · spec: spec_data_management.md */

export interface BackupManifest {
  version: string;
  createdAt: number;
  counts: {
    personas: number;
    chats: number;
    messages: number;
    groups?: number;
    usage?: number;
    councilRuns?: number;
  };
  data: {
    personas?: any[];
    chats?: any[];
    messages?: any[];
    groups?: any[];
    usage?: any[];
    councilRuns?: any[];
  };
}

interface RestorePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  manifest: BackupManifest;
  onConfirmRestore: (options: {
    restorePersonas: boolean;
    restoreChats: boolean;
    restoreGroups: boolean;
    conflictStrategy: 'replace' | 'duplicate' | 'skip';
  }) => void;
}

export function RestorePreviewModal({
  isOpen,
  onClose,
  manifest,
  onConfirmRestore,
}: RestorePreviewModalProps) {
  const [restorePersonas, setRestorePersonas] = useState(true);
  const [restoreChats, setRestoreChats] = useState(true);
  const [restoreGroups, setRestoreGroups] = useState(true);
  const [conflictStrategy, setConflictStrategy] = useState<'replace' | 'duplicate' | 'skip'>(
    'duplicate',
  );

  if (!isOpen || !manifest) return null;

  const handleConfirm = () => {
    onConfirmRestore({
      restorePersonas,
      restoreChats,
      restoreGroups,
      conflictStrategy,
    });
    onClose();
  };

  return (
    <div className="backdrop-blur-xs fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-paper)] shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="restore-preview-title"
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] p-4">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-[var(--color-accent)]" />
            <h2 id="restore-preview-title" className="font-display text-xl text-[var(--color-ink)]">
              Restore Backup Preview
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close restore preview modal"
            className="rounded p-1.5 text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content & Metadata */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* Manifest Summary Card */}
          <div className="space-y-3 rounded-[var(--radius-sm)] border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] p-4">
            <div className="flex items-center justify-between font-mono text-xs text-[var(--color-ink-muted)]">
              <span>Schema: {manifest.version || 'v1'}</span>
              <span>
                Created: {new Date(manifest.createdAt || Date.now()).toLocaleDateString()}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-4">
              <div className="space-y-1 rounded border border-[var(--color-border-hairline)] bg-[var(--color-paper)] p-3 text-center">
                <Users className="mx-auto h-4 w-4 text-[var(--color-accent)]" />
                <div className="font-display text-lg text-[var(--color-ink)]">
                  {manifest.counts?.personas || 0}
                </div>
                <div className="font-mono text-[10px] text-[var(--color-ink-muted)]">Personas</div>
              </div>

              <div className="space-y-1 rounded border border-[var(--color-border-hairline)] bg-[var(--color-paper)] p-3 text-center">
                <MessageSquare className="mx-auto h-4 w-4 text-[var(--color-accent)]" />
                <div className="font-display text-lg text-[var(--color-ink)]">
                  {manifest.counts?.chats || 0}
                </div>
                <div className="font-mono text-[10px] text-[var(--color-ink-muted)]">Chats</div>
              </div>

              <div className="space-y-1 rounded border border-[var(--color-border-hairline)] bg-[var(--color-paper)] p-3 text-center">
                <FileText className="mx-auto h-4 w-4 text-[var(--color-accent)]" />
                <div className="font-display text-lg text-[var(--color-ink)]">
                  {manifest.counts?.messages || 0}
                </div>
                <div className="font-mono text-[10px] text-[var(--color-ink-muted)]">Messages</div>
              </div>

              <div className="space-y-1 rounded border border-[var(--color-border-hairline)] bg-[var(--color-paper)] p-3 text-center">
                <FileText className="mx-auto h-4 w-4 text-[var(--color-accent)]" />
                <div className="font-display text-lg text-[var(--color-ink)]">
                  {manifest.counts?.councilRuns || 0}
                </div>
                <div className="font-mono text-[10px] text-[var(--color-ink-muted)]">
                  Council runs
                </div>
              </div>
            </div>
          </div>

          {/* Scope Toggles */}
          <div className="space-y-3">
            <h3 className="font-mono text-xs uppercase tracking-widest text-[var(--color-ink-muted)]">
              Restore Scope
            </h3>
            <div className="space-y-2">
              <label className="flex cursor-pointer items-center justify-between rounded-[var(--radius-sm)] border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] p-3">
                <span className="font-body flex items-center gap-2 text-xs text-[var(--color-ink)]">
                  <Users className="h-4 w-4 text-[var(--color-accent)]" /> Restore Custom Personas (
                  {manifest.counts?.personas || 0})
                </span>
                <input
                  type="checkbox"
                  checked={restorePersonas}
                  onChange={(e) => setRestorePersonas(e.target.checked)}
                  className="rounded border-[var(--color-border)] text-[var(--color-accent)] focus:ring-[var(--color-focus)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-[var(--radius-sm)] border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] p-3">
                <span className="font-body flex items-center gap-2 text-xs text-[var(--color-ink)]">
                  <MessageSquare className="h-4 w-4 text-[var(--color-accent)]" /> Restore Chat
                  Sessions & History ({manifest.counts?.chats || 0})
                </span>
                <input
                  type="checkbox"
                  checked={restoreChats}
                  onChange={(e) => setRestoreChats(e.target.checked)}
                  className="rounded border-[var(--color-border)] text-[var(--color-accent)] focus:ring-[var(--color-focus)]"
                />
              </label>
            </div>
          </div>

          {/* Collision Resolution Strategy */}
          <div className="space-y-3">
            <h3 className="font-mono text-xs uppercase tracking-widest text-[var(--color-ink-muted)]">
              Conflict Resolution Strategy
            </h3>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
              {(['duplicate', 'replace', 'skip'] as const).map((strat) => (
                <button
                  key={strat}
                  type="button"
                  onClick={() => setConflictStrategy(strat)}
                  className={`rounded-[var(--radius-sm)] border p-3 text-left transition-all focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)] ${
                    conflictStrategy === strat
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent-subtle)] font-semibold'
                      : 'border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] hover:border-[var(--color-border)]'
                  }`}
                >
                  <div className="font-mono text-xs uppercase text-[var(--color-ink)]">
                    {strat === 'duplicate'
                      ? 'Keep Both'
                      : strat === 'replace'
                        ? 'Overwrite'
                        : 'Skip Conflict'}
                  </div>
                  <div className="mt-1 text-[10px] text-[var(--color-ink-muted)]">
                    {strat === 'duplicate'
                      ? 'Assign new UUID and append (Imported)'
                      : strat === 'replace'
                        ? 'Overwrite local records with import'
                        : 'Keep local version unchanged'}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Bar */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] p-4">
          <button
            onClick={onClose}
            className="btn-hallmark bg-[var(--color-paper)] text-xs focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)]"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={!restorePersonas && !restoreChats}
            className="btn-hallmark bg-[var(--color-accent)] text-xs text-white hover:bg-[var(--color-accent-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--color-focus)] disabled:opacity-40"
          >
            Confirm & Commit Restore
          </button>
        </div>
      </div>
    </div>
  );
}
