'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { deleteChatWithDependents } from '@/lib/db/chatLifecycle';
import {
  LayoutDashboard,
  Users,
  MessageSquare,
  Settings,
  Plus,
  Search,
  ChevronRight,
  ShieldAlert,
  BookOpen,
  Keyboard,
  Menu,
  X,
  Pencil,
  Trash2,
  Check,
} from 'lucide-react';
import { SearchPalette } from '@/components/search/SearchPalette';
import { KeyboardShortcutsModal } from '@/components/ui/KeyboardShortcutsModal';

/* Hallmark · genre: editorial · macrostructure: N3 · theme: studio · nav: N3 */

export function Sidebar() {
  const pathname = usePathname();

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [deletingChat, setDeletingChat] = useState<{ id: string; title: string } | null>(null);

  const handleSaveRename = async (id: string) => {
    if (editingTitle.trim()) {
      await db.chats.update(id, { title: editingTitle.trim(), updatedAt: Date.now() });
    }
    setEditingChatId(null);
    setEditingTitle('');
  };

  const handleDeleteChat = async (id: string) => {
    await deleteChatWithDependents(id);
    setDeletingChat(null);
  };

  const groups = useLiveQuery(() => db.groups.toArray()) || [];
  const personas = useLiveQuery(() => db.personas.toArray()) || [];
  const recentChats =
    useLiveQuery(() => db.chats.orderBy('updatedAt').reverse().limit(30).toArray()) || [];

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;
  const startOf7Days = startOfToday - 6 * 86400000;

  const dateGroups: { label: string; chats: typeof recentChats }[] = [
    { label: 'Today', chats: recentChats.filter((c) => c.updatedAt >= startOfToday) },
    {
      label: 'Yesterday',
      chats: recentChats.filter(
        (c) => c.updatedAt >= startOfYesterday && c.updatedAt < startOfToday,
      ),
    },
    {
      label: 'Previous 7 Days',
      chats: recentChats.filter(
        (c) => c.updatedAt >= startOf7Days && c.updatedAt < startOfYesterday,
      ),
    },
    { label: 'Older', chats: recentChats.filter((c) => c.updatedAt < startOf7Days) },
  ].filter((g) => g.chats.length > 0);

  // Close mobile drawer on route change
  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  // Global keydown listeners for Cmd/Ctrl+K and Cmd/Ctrl+/
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsSearchOpen(true);
      } else if ((e.metaKey || e.ctrlKey) && e.key === '/') {
        e.preventDefault();
        setIsShortcutsOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const isActive = (path: string) => {
    if (path === '/') return pathname === '/';
    return pathname.startsWith(path);
  };

  return (
    <>
      <SearchPalette />
      <KeyboardShortcutsModal isOpen={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />

      {/* Mobile Floating Menu Hamburger Button (< md) */}
      <button
        onClick={() => setIsMobileOpen(!isMobileOpen)}
        aria-label="Toggle Navigation Sidebar"
        aria-expanded={isMobileOpen}
        className="fixed left-4 top-4 z-40 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-paper-2)] p-2.5 text-[var(--color-ink)] shadow-md focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)] md:hidden"
      >
        {isMobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      {/* Mobile Backdrop Overlay */}
      {isMobileOpen && (
        <div
          onClick={() => setIsMobileOpen(false)}
          className="backdrop-blur-xs fixed inset-0 z-40 bg-black/50 transition-opacity md:hidden"
        />
      )}

      {/* Sidebar Navigation Panel */}
      <aside
        className={`font-body fixed top-0 z-40 flex h-screen w-64 shrink-0 flex-col justify-between border-r border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] text-sm transition-transform duration-200 ease-in-out md:sticky ${
          isMobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="space-y-6 overflow-y-auto p-4">
          {/* Workspace Masthead */}
          <div className="space-y-1 pt-2 md:pt-0">
            <div className="font-display text-xl font-medium tracking-tight text-[var(--color-ink)]">
              Council of Minds
            </div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--color-ink-muted)]">
              BYOK Dialectic Workspace
            </div>
          </div>

          {/* Quick Search Palette Trigger (Cmd+K) */}
          <button
            onClick={() => {
              setIsSearchOpen(true);
              setIsMobileOpen(false);
            }}
            aria-label="Open global search command palette (Command + K)"
            className="group flex w-full items-center justify-between rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-paper)] px-3 py-2 text-xs text-[var(--color-ink-muted)] transition-all hover:border-[var(--color-accent)] hover:text-[var(--color-ink)] focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)]"
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5 text-[var(--color-accent)]" /> Search...
            </span>
            <kbd className="rounded border border-[var(--color-border-hairline)] bg-[var(--color-paper-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--color-ink-muted)]">
              ⌘K
            </kbd>
          </button>

          {/* Main Navigation Links */}
          <nav className="space-y-1">
            <Link
              href="/"
              className={`flex items-center gap-3 rounded-[var(--radius-sm)] px-3 py-2 transition-colors focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)] ${
                isActive('/')
                  ? 'shadow-xs border border-[var(--color-border-hairline)] bg-[var(--color-paper)] font-semibold text-[var(--color-ink)]'
                  : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]'
              }`}
            >
              <LayoutDashboard className="h-4 w-4 text-[var(--color-accent)]" />
              <span>Dashboard</span>
            </Link>

            <Link
              href="/personas"
              className={`flex items-center gap-3 rounded-[var(--radius-sm)] px-3 py-2 transition-colors focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)] ${
                isActive('/personas') && !pathname.startsWith('/personas/groups')
                  ? 'shadow-xs border border-[var(--color-border-hairline)] bg-[var(--color-paper)] font-semibold text-[var(--color-ink)]'
                  : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]'
              }`}
            >
              <Users className="h-4 w-4 text-[var(--color-accent)]" />
              <span>Persona Library</span>
            </Link>

            <Link
              href="/personas/groups"
              className={`flex items-center gap-3 rounded-[var(--radius-sm)] px-3 py-2 transition-colors focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)] ${
                isActive('/personas/groups')
                  ? 'shadow-xs border border-[var(--color-border-hairline)] bg-[var(--color-paper)] font-semibold text-[var(--color-ink)]'
                  : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]'
              }`}
            >
              <MessageSquare className="h-4 w-4 text-[var(--color-accent)]" />
              <span>Persona Groups</span>
            </Link>
          </nav>

          {/* Saved Groups Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-2 font-mono text-[10px] uppercase tracking-wider text-[var(--color-ink-muted)]">
              <span>Saved Rosters</span>
              <Link
                href="/personas/groups"
                aria-label="Create new roster group"
                className="hover:text-[var(--color-accent)]"
              >
                <Plus className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="space-y-0.5">
              {groups.length === 0 ? (
                <div className="px-3 py-1 font-mono text-[11px] italic text-[var(--color-ink-muted)]">
                  No saved rosters
                </div>
              ) : (
                groups.slice(0, 5).map((g) => {
                  const memberPersonas = personas.filter((p) => g.personaIds?.includes(p.id));
                  return (
                    <Link
                      key={g.id}
                      href={`/chat/council/new?group=${g.id}`}
                      className="group flex items-center justify-between rounded-[var(--radius-sm)] px-3 py-1.5 text-xs text-[var(--color-ink-muted)] transition-colors hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]"
                      title={`Launch Council Debate with ${g.name}`}
                    >
                      <span className="flex-1 truncate">{g.name}</span>
                      <div className="ml-2 flex shrink-0 items-center -space-x-1.5">
                        {memberPersonas.slice(0, 3).map((m) => (
                          <div
                            key={m.id}
                            className="flex h-4 w-4 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-paper-2)] font-mono text-[9px] font-semibold text-[var(--color-accent)]"
                            title={m.name}
                          >
                            {m.name.charAt(0)}
                          </div>
                        ))}
                        {memberPersonas.length > 3 && (
                          <span className="pl-1 font-mono text-[9px] text-[var(--color-ink-muted)]">
                            +{memberPersonas.length - 3}
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })
              )}
              {groups.length > 0 && (
                <Link
                  href="/personas/groups"
                  className="block px-3 py-1 font-mono text-[11px] text-[var(--color-accent)] hover:underline"
                >
                  See all rosters ({groups.length}) &rarr;
                </Link>
              )}
            </div>
          </div>

          {/* Recent Sessions */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-2 font-mono text-[10px] uppercase tracking-wider text-[var(--color-ink-muted)]">
              <span>Recent Sessions ({recentChats.length})</span>
              <button
                onClick={() => {
                  setIsSearchOpen(true);
                  setIsMobileOpen(false);
                }}
                className="font-normal transition-colors hover:text-[var(--color-accent)]"
                title="Search all historical sessions (⌘K)"
              >
                ⌘K
              </button>
            </div>
            <div className="scrollbar-thin max-h-56 space-y-3 overflow-y-auto pr-1">
              {recentChats.length === 0 ? (
                <div className="rounded-[var(--radius-sm)] border border-dashed border-[var(--color-border-hairline)] px-3 py-2 font-mono text-[11px] italic text-[var(--color-ink-muted)]">
                  No active sessions yet
                </div>
              ) : (
                dateGroups.map((group) => (
                  <div key={group.label} className="space-y-0.5">
                    <div className="px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[var(--color-ink-muted)] opacity-75">
                      {group.label}
                    </div>
                    {group.chats.map((c) => {
                      const href =
                        c.type === 'council' ? `/chat/council/${c.id}` : `/chat/1-on-1/${c.id}`;
                      const isCurrent = pathname === href;
                      const isEditing = editingChatId === c.id;
                      const singlePersona =
                        c.type === '1-on-1' ? personas.find((p) => p.id === c.personaId) : null;
                      const councilPersonas =
                        c.type === 'council'
                          ? personas.filter((p) => c.personaIds?.includes(p.id))
                          : [];

                      if (isEditing) {
                        return (
                          <div
                            key={c.id}
                            className="border-[var(--color-accent)]/50 flex items-center gap-1 rounded-[var(--radius-sm)] border bg-[var(--color-paper)] px-2 py-1 text-xs"
                          >
                            <input
                              type="text"
                              value={editingTitle}
                              onChange={(e) => setEditingTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveRename(c.id);
                                if (e.key === 'Escape') setEditingChatId(null);
                              }}
                              autoFocus
                              className="flex-1 bg-transparent px-1 py-0.5 font-mono text-xs text-[var(--color-ink)] focus:outline-none"
                            />
                            <button
                              onClick={() => handleSaveRename(c.id)}
                              className="p-1 text-[var(--color-accent)] hover:text-emerald-500"
                              title="Save title"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => setEditingChatId(null)}
                              className="p-1 text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
                              title="Cancel"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={c.id}
                          className={`group relative flex items-center justify-between rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs transition-colors ${
                            isCurrent
                              ? 'shadow-xs border border-[var(--color-border-hairline)] bg-[var(--color-paper)] font-semibold text-[var(--color-ink)]'
                              : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]'
                          }`}
                        >
                          <Link href={href} className="flex min-w-0 flex-1 items-center gap-2">
                            {c.type === '1-on-1' ? (
                              <div
                                className="border-[var(--color-accent)]/30 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border bg-[var(--color-accent-subtle)] font-mono text-[9px] font-semibold text-[var(--color-accent)]"
                                title={singlePersona?.name || '1-on-1 Persona'}
                              >
                                {singlePersona?.name?.charAt(0) || 'P'}
                              </div>
                            ) : (
                              <div className="flex shrink-0 items-center -space-x-1">
                                {councilPersonas.slice(0, 2).map((cp) => (
                                  <div
                                    key={cp.id}
                                    className="flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-paper-2)] font-mono text-[8px] font-semibold text-[var(--color-accent)]"
                                    title={cp.name}
                                  >
                                    {cp.name.charAt(0)}
                                  </div>
                                ))}
                                {councilPersonas.length === 0 && (
                                  <Users className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent)] opacity-70" />
                                )}
                              </div>
                            )}
                            <span className="flex-1 truncate">{c.title}</span>
                          </Link>

                          {/* Hover action buttons */}
                          <div className="flex shrink-0 items-center gap-1 pl-1 opacity-0 transition-opacity group-hover:opacity-100">
                            <button
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setEditingChatId(c.id);
                                setEditingTitle(c.title);
                              }}
                              className="p-1 text-[var(--color-ink-muted)] transition-colors hover:text-[var(--color-accent)]"
                              title="Rename session"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setDeletingChat({ id: c.id, title: c.title });
                              }}
                              className="p-1 text-[var(--color-ink-muted)] transition-colors hover:text-red-500"
                              title="Delete session"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Delete Confirmation Modal */}
        {deletingChat && (
          <div className="backdrop-blur-xs fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="animate-in fade-in zoom-in-95 w-full max-w-sm space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border-hairline)] bg-[var(--color-paper)] p-5 shadow-xl duration-150">
              <div className="flex items-center gap-3 text-red-600">
                <ShieldAlert className="h-5 w-5 shrink-0" />
                <h3 className="text-sm font-semibold text-[var(--color-ink)]">Delete Session?</h3>
              </div>
              <p className="text-xs text-[var(--color-ink-muted)]">
                Are you sure you want to delete{' '}
                <span className="font-semibold text-[var(--color-ink)]">
                  &quot;{deletingChat.title}&quot;
                </span>
                ? This will permanently remove the chat session and transcript history from local
                storage.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setDeletingChat(null)}
                  className="rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-1.5 font-mono text-xs text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-2)]"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleDeleteChat(deletingChat.id)}
                  className="shadow-xs rounded-[var(--radius-md)] bg-red-600 px-3 py-1.5 font-mono text-xs text-white transition-colors hover:bg-red-700"
                >
                  Delete Session
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Footer Navigation Bar */}
        <div className="space-y-1 border-t border-[var(--color-border-hairline)] p-4">
          <button
            onClick={() => {
              setIsShortcutsOpen(true);
              setIsMobileOpen(false);
            }}
            className="flex w-full items-center justify-between rounded-[var(--radius-sm)] px-3 py-2 text-xs text-[var(--color-ink-muted)] transition-colors hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)] focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)]"
          >
            <span className="flex items-center gap-3">
              <Keyboard className="h-4 w-4 text-[var(--color-accent)]" /> Shortcuts
            </span>
            <kbd className="rounded border border-[var(--color-border-hairline)] bg-[var(--color-paper)] px-1.5 py-0.5 font-mono text-[10px]">
              ⌘/
            </kbd>
          </button>

          <Link
            href="/privacy"
            className={`flex items-center gap-3 rounded-[var(--radius-sm)] px-3 py-2 text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)] ${
              isActive('/privacy')
                ? 'bg-[var(--color-paper)] font-semibold text-[var(--color-ink)]'
                : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]'
            }`}
          >
            <ShieldAlert className="h-4 w-4 text-[var(--color-accent)]" />
            <span>Privacy Memo</span>
          </Link>

          <Link
            href="/docs"
            className={`flex items-center gap-3 rounded-[var(--radius-sm)] px-3 py-2 text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)] ${
              isActive('/docs')
                ? 'bg-[var(--color-paper)] font-semibold text-[var(--color-ink)]'
                : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]'
            }`}
          >
            <BookOpen className="h-4 w-4 text-[var(--color-accent)]" />
            <span>Documentation</span>
          </Link>

          <Link
            href="/settings"
            className={`flex items-center gap-3 rounded-[var(--radius-sm)] px-3 py-2 text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-[var(--color-focus)] ${
              isActive('/settings')
                ? 'bg-[var(--color-paper)] font-semibold text-[var(--color-ink)]'
                : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]'
            }`}
          >
            <Settings className="h-4 w-4 text-[var(--color-accent)]" />
            <span>Settings</span>
          </Link>
        </div>
      </aside>
    </>
  );
}
