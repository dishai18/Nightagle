import React, { useState } from 'react';
import { Archive, ArchiveRestore, Check, Edit3, History, MessageSquare, Pin, Plus, Search, Trash2, X } from 'lucide-react';
import { filterAndSortChats, formatChatHistoryDate } from '../core/chatHistory';
import type { ChatThread } from '../core/types';

interface ChatHistoryModalProps {
  open: boolean;
  chats: ChatThread[];
  activeChatId: string;
  nowISO: string;
  onClose: () => void;
  onSelectChat: (chatId: string) => void;
  onNewChat: (temporary?: boolean) => void;
  onTogglePin: (chatId: string) => void;
  onToggleArchive?: (chatId: string) => void;
  onRenameChat: (chatId: string, newTitle: string) => void;
  onDeleteChat: (chatId: string) => void;
}

export const ChatHistoryModal: React.FC<ChatHistoryModalProps> = ({
  open,
  chats,
  activeChatId,
  nowISO,
  onClose,
  onSelectChat,
  onNewChat,
  onTogglePin,
  onToggleArchive,
  onRenameChat,
  onDeleteChat,
}) => {
  const [query, setQuery] = useState('');
  const [viewFilter, setViewFilter] = useState<'active' | 'archived'>('active');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  if (!open) return null;

  const archivedCount = chats.filter((c) => Boolean(c.archived)).length;
  const activeCount = chats.length - archivedCount;
  const sortedChats = filterAndSortChats(chats, query, {
    includeArchived: viewFilter === 'archived',
    onlyArchived: viewFilter === 'archived',
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chat history"
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      <div className="w-full max-w-2xl max-h-[86dvh] flex flex-col rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[var(--na-border)] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-5 h-5 text-[var(--na-wine)] shrink-0" />
            <h2 className="font-display text-base sm:text-lg font-semibold whitespace-nowrap">Chat History</h2>
            <span className="text-xs px-2 py-0.5 rounded-lg bg-[var(--na-surface-muted)] tabular-nums text-[#6B5B7B] dark:text-[#BBAAD0]">
              {chats.length}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            <button
              type="button"
              onClick={() => {
                onNewChat(false);
                onClose();
              }}
              className="min-h-[36px] px-3 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New chat</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onNewChat(true);
                onClose();
              }}
              className="min-h-[36px] px-2.5 rounded-xl border border-[var(--na-border)] text-xs font-medium"
            >
              Temp
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chat history"
              className="min-h-[36px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:bg-[var(--na-surface-muted)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search + Filter */}
        <div className="px-4 sm:px-5 py-3 border-b border-[var(--na-border)] bg-[var(--na-canvas)]/50 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B5B7B]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles and past messages…"
              aria-label="Search all chat history"
              className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] text-sm"
            />
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setViewFilter('active')}
              className={`min-h-[32px] px-3 rounded-xl font-medium ${
                viewFilter === 'active'
                  ? 'bg-[var(--na-wine)] text-white'
                  : 'border border-[var(--na-border)] bg-[var(--na-surface)]'
              }`}
            >
              Active ({activeCount})
            </button>
            <button
              type="button"
              onClick={() => setViewFilter('archived')}
              className={`min-h-[32px] px-3 rounded-xl font-medium ${
                viewFilter === 'archived'
                  ? 'bg-[var(--na-wine)] text-white'
                  : 'border border-[var(--na-border)] bg-[var(--na-surface)]'
              }`}
            >
              Archived ({archivedCount})
            </button>
          </div>
        </div>

        {/* Thread list */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-2">
          {sortedChats.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#6B5B7B] dark:text-[#BBAAD0]">
              {viewFilter === 'archived'
                ? 'No archived conversations yet.'
                : 'No matching conversations found.'}
            </div>
          ) : (
            sortedChats.map((c) => {
              const lastMsg = c.messages[c.messages.length - 1];
              const isActive = c.id === activeChatId;
              const isEditing = renamingId === c.id;

              return (
                <div
                  key={c.id}
                  className={`rounded-2xl border p-3.5 transition-colors flex items-start justify-between gap-2.5 ${
                    isActive
                      ? 'border-[var(--na-wine)] bg-[var(--na-blush)]/45'
                      : 'border-[var(--na-border)] bg-[var(--na-surface)] hover:bg-[var(--na-surface-muted)]/60'
                  }`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const next = renameValue.trim();
                        if (next) onRenameChat(c.id, next);
                        setRenamingId(null);
                      }}
                      className="flex-1 flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        aria-label={`Rename ${c.title}`}
                        autoFocus
                        className="flex-1 min-h-[38px] px-3 rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] text-sm"
                      />
                      <button
                        type="submit"
                        aria-label="Save chat title"
                        className="min-h-[38px] px-3 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectChat(c.id);
                        onClose();
                      }}
                      className="flex-1 min-w-0 text-left space-y-1"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <MessageSquare className="w-3.5 h-3.5 text-[var(--na-wine)] shrink-0" />
                        <span className="font-medium text-sm truncate">
                          {c.pinned ? '📌 ' : ''}
                          {c.temporary ? '🫧 ' : ''}
                          {c.title}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#6B5B7B] dark:text-[#BBAAD0] tabular-nums">
                        {c.messages.length} msg{c.messages.length === 1 ? '' : 's'} · {formatChatHistoryDate(c.updatedAtISO, nowISO)}
                      </div>
                      {lastMsg ? (
                        <p className="text-xs text-[#524361] dark:text-[#C9BBD8] line-clamp-1">
                          {lastMsg.role === 'user' ? 'You: ' : 'Nightangle: '}
                          {lastMsg.content.replace(/[*_`#]/g, '')}
                        </p>
                      ) : (
                        <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0] italic">No messages yet</p>
                      )}
                    </button>
                  )}

                  {!isEditing && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Rename conversation ${c.title}`}
                        onClick={() => {
                          setRenamingId(c.id);
                          setRenameValue(c.title);
                        }}
                        className="min-h-[36px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:bg-[var(--na-surface-muted)]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={c.pinned ? `Unpin conversation ${c.title}` : `Pin conversation ${c.title}`}
                        onClick={() => onTogglePin(c.id)}
                        className={`min-h-[36px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:bg-[var(--na-surface-muted)] ${
                          c.pinned ? 'text-[var(--na-wine)]' : ''
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      {onToggleArchive && (
                        <button
                          type="button"
                          aria-label={c.archived ? `Unarchive conversation ${c.title}` : `Archive conversation ${c.title}`}
                          onClick={() => onToggleArchive(c.id)}
                          className="min-h-[36px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:bg-[var(--na-surface-muted)]"
                        >
                          {c.archived ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                        </button>
                      )}
                      {chats.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Delete conversation ${c.title}`}
                          onClick={() => onDeleteChat(c.id)}
                          className="min-h-[36px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:bg-[var(--na-surface-muted)] hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
