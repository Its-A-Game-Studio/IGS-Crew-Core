import React, { useState } from 'react';
import { Check, LogOut, Moon, Sparkles, Sun } from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sanitizeText } from '../lib/studioUtils';
import { useWorkspace } from '../context/WorkspaceContext';
import { useTheme } from '../context/ThemeContext';
import { FIELD_LIMITS } from '../types/models';

export function ProfileView() {
  const {
    currentMember,
    memberEmails,
    models,
    missingIndianCount,
    addIndianPack,
    logout,
  } = useWorkspace();
  const { theme, setTheme } = useTheme();

  const [displayName, setDisplayName] = useState(currentMember?.displayName || '');
  const [specialty, setSpecialty] = useState(currentMember?.specialty || '');
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [addingIndian, setAddingIndian] = useState(false);

  if (!currentMember) return null;

  const email = memberEmails[currentMember.uid] || '';
  const myModels = models.filter((m) => m.assignedTo === currentMember.uid);
  const completedCount = myModels.filter((m) => m.status === 'Completed').length;
  const activeCount = myModels.filter((m) => m.status !== 'Completed').length;

  const roleTitle =
    currentMember.role === 'owner'
      ? 'Workspace Owner'
      : currentMember.role === 'manager'
        ? 'Production Manager'
        : '3D Modeler';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeText(displayName, FIELD_LIMITS.displayNameMax);
    if (!cleanName) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'members', currentMember.uid), {
        displayName: cleanName,
        specialty: sanitizeText(specialty, FIELD_LIMITS.specialtyMax),
        updatedAt: serverTimestamp(),
      });
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 2000);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `members/${currentMember.uid}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="max-w-[920px] mx-auto px-4 sm:px-6 lg:px-10 py-8 md:py-10 space-y-7">
      <div className="pb-6 border-b border-[#E5E5E5] dark:border-[#2D2D2A] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-hand text-4xl sm:text-[42px] leading-none font-semibold text-[#171717] dark:text-[#F5F5F0]">
            Profile
          </h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
            {roleTitle}
            {email ? ` · ${email}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#1A1A18] border border-[#171717] dark:border-[#2D2D2A] text-xs font-ui font-medium text-[#171717] dark:text-[#F5F5F0] hover:bg-[#171717] hover:text-white dark:hover:border-[#F5C542] transition-colors self-start sm:self-auto cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>

      {/* Compact Personal Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-5">
          <div className="font-ui text-xs text-neutral-500 dark:text-neutral-400">Role</div>
          <div className="mt-1 font-ui text-lg font-semibold text-[#171717] dark:text-[#F5F5F0]">
            {roleTitle}
          </div>
        </div>
        <div className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-5">
          <div className="font-ui text-xs text-neutral-500 dark:text-neutral-400">
            Active Assigned
          </div>
          <div className="mt-1 font-ui text-2xl font-bold tabular-nums text-[#171717] dark:text-[#F5F5F0]">
            {activeCount}
          </div>
        </div>
        <div className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-5">
          <div className="font-ui text-xs text-neutral-500 dark:text-neutral-400">
            Completed Models
          </div>
          <div className="mt-1 font-ui text-2xl font-bold tabular-nums text-[#171717] dark:text-[#F5F5F0]">
            {completedCount}
          </div>
        </div>
      </div>

      {/* Appearance Selector */}
      <section className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-hand text-2xl font-semibold text-[#171717] dark:text-[#F5F5F0]">
            Appearance
          </h2>
          <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
            Switch between off-white Swiss studio paper and obsidian dark workspace.
          </p>
        </div>

        <div
          role="group"
          aria-label="Theme preference"
          className="inline-flex items-center border border-[#E5E5E5] dark:border-[#2D2D2A] bg-[#F5F5F0] dark:bg-[#141412] self-start sm:self-auto shrink-0"
        >
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-ui whitespace-nowrap cursor-pointer transition-colors ${
              theme === 'light'
                ? 'bg-[#171717] text-white font-medium'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0]'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            Light
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-ui whitespace-nowrap border-l border-[#E5E5E5] dark:border-[#2D2D2A] cursor-pointer transition-colors ${
              theme === 'dark'
                ? 'bg-[#F5C542] text-[#171717] font-semibold'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0]'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            Dark
          </button>
        </div>
      </section>

      {/* Editable Details */}
      <section className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-6">
        <h2 className="font-hand text-2xl font-semibold text-[#171717] dark:text-[#F5F5F0] mb-4">
          Workspace Identity
        </h2>

        <form onSubmit={handleSaveProfile} className="space-y-4 max-w-lg">
          <label className="block">
            <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1.5">
              Display Name
            </span>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.displayNameMax}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#F5F5F0] dark:bg-[#141412] border border-[#E5E5E5] dark:border-[#2D2D2A] focus:border-[#171717] dark:focus:border-[#F5C542] focus:outline-none text-sm text-[#171717] dark:text-[#F5F5F0]"
            />
          </label>

          <label className="block">
            <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1.5">
              Specialty / Discipline
            </span>
            <input
              type="text"
              maxLength={FIELD_LIMITS.specialtyMax}
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              placeholder="e.g. Hard Surface, Vehicles, Lookdev"
              className="w-full px-3.5 py-2.5 bg-[#F5F5F0] dark:bg-[#141412] border border-[#E5E5E5] dark:border-[#2D2D2A] focus:border-[#171717] dark:focus:border-[#F5C542] focus:outline-none text-sm text-[#171717] dark:text-[#F5F5F0]"
            />
          </label>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-[#171717] dark:bg-[#F5C542] text-white dark:text-[#171717] text-xs font-ui font-semibold hover:bg-neutral-800 dark:hover:bg-[#eab82f] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
            {savedFlag && (
              <span className="inline-flex items-center gap-1 font-ui text-xs text-emerald-800 dark:text-emerald-400">
                <Check className="w-3.5 h-3.5" />
                Saved
              </span>
            )}
          </div>
        </form>
      </section>

      {/* Indian 3D Models Pack loader for Owner & Managers */}
      {(currentMember.role === 'owner' || currentMember.role === 'manager') &&
        missingIndianCount > 0 && (
          <section className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-hand text-2xl font-semibold text-[#171717] dark:text-[#F5F5F0]">
                Indian 3D Models Pack
              </h2>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                Add Mumbai Auto Rickshaw, Classic 350 Cruiser, Jaipur Jharokha Balcony, Thanjavur
                Brass Kuthuvilakku, and Varanasi Classical Sitar with studio references.
              </p>
            </div>
            <button
              type="button"
              disabled={addingIndian}
              onClick={async () => {
                setAddingIndian(true);
                try {
                  await addIndianPack();
                } finally {
                  setAddingIndian(false);
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#F5C542] text-[#171717] text-xs font-ui font-semibold hover:bg-[#eab82f] disabled:opacity-50 shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {addingIndian
                ? 'Adding Models...'
                : `Add Indian 3D Models (${missingIndianCount})`}
            </button>
          </section>
        )}
    </main>
  );
}
