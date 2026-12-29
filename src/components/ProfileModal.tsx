import { Check, Pencil, Plus, Trash2, User, X } from 'lucide-react';
import { useState } from 'react';
import type { PlayerProfile } from '../music/types';
import { MAX_PROFILES } from '../store/useAppStore';

interface ProfileModalProps {
  profiles: PlayerProfile[];
  activeProfileId: string;
  onSwitch: (id: string) => void;
  onAdd: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

function countStars(profile: PlayerProfile): number {
  return Object.values(profile.bestRecords).reduce((sum, r) => sum + r.bestStars, 0);
}

export function ProfileModal({
  profiles,
  activeProfileId,
  onSwitch,
  onAdd,
  onRename,
  onDelete,
  onClose,
}: ProfileModalProps) {
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setNewName('');
    onClose();
  };

  const startEdit = (profile: PlayerProfile) => {
    setEditingId(profile.id);
    setEditingName(profile.name);
  };

  const commitEdit = (id: string) => {
    if (editingName.trim()) {
      onRename(id, editingName.trim());
    }
    setEditingId(null);
    setEditingName('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm sm:p-6">
      <div className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white text-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <User size={20} className="text-indigo-600" />
            <h2 className="text-xl font-black">Profiles</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profiles"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
          {profiles.map((profile) => {
            const isActive = profile.id === activeProfileId;
            const isEditing = editingId === profile.id;
            const stars = countStars(profile);
            const completed = Object.keys(profile.bestRecords).length;

            return (
              <div
                key={profile.id}
                className={`flex items-center gap-2 rounded-2xl border-2 px-3.5 py-2.5 transition ${
                  isActive
                    ? 'border-indigo-600 bg-indigo-50/70'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                {isEditing ? (
                  <form
                    className="flex flex-1 items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      commitEdit(profile.id);
                    }}
                  >
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      maxLength={40}
                      autoFocus
                      aria-label="Profile name"
                      className="min-w-0 flex-1 rounded-xl border border-indigo-300 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Save profile name"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white hover:bg-indigo-700"
                    >
                      <Check size={16} />
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onSwitch(profile.id);
                        onClose();
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-extrabold text-slate-900">
                          {profile.name}
                        </span>
                        {isActive && (
                          <span className="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-medium text-slate-500">
                        {stars} {stars === 1 ? 'star' : 'stars'} · {completed}{' '}
                        {completed === 1 ? 'level' : 'levels'} played
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => startEdit(profile)}
                      aria-label={`Rename ${profile.name}`}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                    >
                      <Pencil size={15} />
                    </button>

                    {profiles.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDelete(profile.id)}
                        aria-label={`Delete ${profile.name}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>

        {profiles.length < MAX_PROFILES && (
          <form
            onSubmit={handleAdd}
            className="flex items-center gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              maxLength={40}
              placeholder="Add profile name..."
              aria-label="New profile name"
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus size={16} />
              <span>Add</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
