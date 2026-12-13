import React, { useState } from 'react';
import { Check, Copy, MailPlus, Trash2, UserCheck, UserX } from 'lucide-react';
import {
  runTransaction,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { emailToInviteId, formatTimestamp, sanitizeText } from '../lib/studioUtils';
import { useWorkspace } from '../context/WorkspaceContext';
import { FIELD_LIMITS, type Invite, type Member, WORKSPACE_ID } from '../types/models';

export function TeamView() {
  const { currentMember, members, memberEmails, invites, invitesReady, models } = useWorkspace();
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'manager' | 'modeler'>('modeler');
  const [sendingInvite, setSendingInvite] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (!currentMember || (currentMember.role !== 'owner' && currentMember.role !== 'manager')) {
    return (
      <main className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-12">
        <div className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-8 max-w-lg">
          <h1 className="font-hand text-3xl font-semibold text-[#171717] dark:text-[#F5F5F0]">
            Restricted Area
          </h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
            Team invitations and role management are only available to Managers and Owners.
          </p>
        </div>
      </main>
    );
  }

  const isOwner = currentMember.role === 'owner';

  const handleCopyWorkspaceUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setNotice(`Share this link: ${window.location.origin}`);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = sanitizeText(inviteEmail.toLowerCase(), FIELD_LIMITS.emailMax);
    if (!normalized || !normalized.includes('@') || !normalized.includes('.')) {
      setNotice('Enter a valid email address.');
      return;
    }

    const roleToAssign: 'manager' | 'modeler' = isOwner ? inviteRole : 'modeler';
    const inviteId = emailToInviteId(normalized);
    if (members.some(m => m.inviteId === inviteId)) {
      setNotice('This account has a profile. Restore paused access or remove the old profile before inviting again.');
      return;
    }
    const inviteRef = doc(db, 'invites', inviteId);

    setNotice(null);
    setSendingInvite(true);
    try {
      const existing = await getDoc(inviteRef);
      const now = serverTimestamp();

      if (existing.exists()) {
        const data = existing.data();
        if (data.status === 'accepted') {
          setNotice(`${normalized} has already accepted an invitation to this workspace.`);
          return;
        }
        await updateDoc(inviteRef, {
          status: 'pending',
          role: roleToAssign,
          invitedBy: currentMember.uid,
          invitedByName: currentMember.displayName,
          updatedAt: now,
        });
      } else {
        await setDoc(inviteRef, {
          workspaceId: WORKSPACE_ID,
          email: normalized,
          role: roleToAssign,
          status: 'pending',
          invitedBy: currentMember.uid,
          invitedByName: currentMember.displayName,
          acceptedBy: '',
          createdAt: now,
          updatedAt: now,
        });
      }

      setInviteEmail('');
      setNotice(
        `Invitation saved for ${normalized} as ${roleToAssign === 'manager' ? 'Manager' : '3D Modeler'}. They can now sign in with Google.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `invites/${inviteId}`);
    } finally {
      setSendingInvite(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    try {
      await updateDoc(doc(db, 'invites', inviteId), {
        status: 'revoked',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `invites/${inviteId}`);
    }
  };

  const removeAccess = async (member?: Member, invite?: Invite) => {
    const uid = member?.uid || invite?.acceptedBy;
    const inviteId = member?.inviteId || invite?.id;
    if (!inviteId || removing || (uid && (!isOwner || uid === currentMember.uid || member?.role === 'owner'))) return;
    const name = member?.displayName || invite?.email;
    const message = uid
      ? 'Remove ' + name + ' from the studio and delete their invitation? They will lose access. Tasks and history will stay unchanged.'
      : 'Delete the invitation for ' + name + '?';
    if (!window.confirm(message)) return;
    setRemoving(true);
    try {
      await runTransaction(db, async tx => {
        const ref = doc(db, 'invites', inviteId);
        const snapshot = await tx.get(ref);
        const live = snapshot.data();
        if (member && !accepted.has(inviteId) && live?.status === 'accepted') throw new Error('Profile is linked');
        if (invite && (!live || live.status !== invite.status || live.acceptedBy !== invite.acceptedBy)) {
          throw new Error('Invitation changed');
        }
        if (uid) {
          const memberRef = doc(db, 'members', uid);
          const profile = (await tx.get(memberRef)).data();
          if (profile && (profile.role === 'owner' || profile.inviteId !== inviteId)) {
            throw new Error('Membership changed');
          }
          if (live?.acceptedBy && live.acceptedBy !== uid) throw new Error('Invitation reassigned');
          if (profile) {
            tx.delete(memberRef);
            tx.delete(doc(db, 'memberPrivate', uid));
          }
        }
        if (live) tx.delete(ref);
      });
      setNotice(uid ? 'Member removed. Tasks and history were preserved.' : 'Invitation deleted.');
    } catch (err) {
      console.error('Removal failed', err);
      window.alert('Nothing was removed. Refresh the team and check your permissions.');
    } finally {
      setRemoving(false);
    }
  };

  const handleRoleChange = async (member: Member, nextRole: 'manager' | 'modeler') => {
    if (!isOwner || member.uid === currentMember.uid || member.role === nextRole) return;
    try {
      await updateDoc(doc(db, 'members', member.uid), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `members/${member.uid}`);
    }
  };

  const handleToggleActive = async (member: Member) => {
    if (!isOwner || member.uid === currentMember.uid) return;
    try {
      await updateDoc(doc(db, 'members', member.uid), {
        active: !member.active,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `members/${member.uid}`);
    }
  };

  const accepted = new Map(invites.filter(i => i.status === 'accepted').map(i => [i.id, i.acceptedBy]));
  const roster = members.filter(m => m.role === 'owner' || accepted.get(m.inviteId) === m.uid);
  const detached = members.filter(m => !roster.includes(m) && m.uid !== currentMember.uid);

  const assignedCount = (uid: string) =>
    models.filter((m) => m.assignedTo === uid && m.status !== 'Completed').length;

  return (
    <main className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-8 md:py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E5E5E5] dark:border-[#2D2D2A]">
        <div>
          <h1 className="font-hand text-4xl sm:text-[42px] leading-none font-semibold text-[#171717] dark:text-[#F5F5F0]">
            Team &amp; Invitations
          </h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
            Invite 3D Modelers and Managers by Google email. Only invited accounts can enter the
            workspace.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyWorkspaceUrl()}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] hover:border-[#171717] dark:hover:border-[#F5C542] text-xs font-ui text-[#171717] dark:text-[#F5F5F0] self-start sm:self-auto shrink-0 cursor-pointer"
        >
          {copiedLink ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              Link Copied
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              Copy Workspace Link
            </>
          )}
        </button>
      </div>

      {/* Invite Form */}
      <section className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-6">
        <h2 className="font-hand text-2xl font-semibold text-[#171717] dark:text-[#F5F5F0] mb-3">
          Invite Team Member
        </h2>

        <form onSubmit={handleCreateInvite} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="email"
            required
            maxLength={FIELD_LIMITS.emailMax}
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="artist@studio.com (Google account email)"
            aria-label="Email address to invite"
            className="md:col-span-6 px-3.5 py-2.5 bg-[#F5F5F0] dark:bg-[#141412] border border-[#E5E5E5] dark:border-[#2D2D2A] focus:border-[#171717] dark:focus:border-[#F5C542] focus:outline-none text-sm text-[#171717] dark:text-[#F5F5F0] placeholder:text-neutral-400 dark:placeholder:text-neutral-500"
          />

          <select
            value={isOwner ? inviteRole : 'modeler'}
            disabled={!isOwner}
            onChange={(e) => setInviteRole(e.target.value as 'manager' | 'modeler')}
            aria-label="Role to assign"
            className="md:col-span-3 px-3.5 py-2.5 bg-[#F5F5F0] dark:bg-[#141412] border border-[#E5E5E5] dark:border-[#2D2D2A] focus:border-[#171717] dark:focus:border-[#F5C542] font-ui text-xs text-[#171717] dark:text-[#F5F5F0] disabled:opacity-70"
          >
            <option value="modeler">3D Modeler</option>
            {isOwner && <option value="manager">Manager</option>}
          </select>

          <button
            type="submit"
            disabled={sendingInvite}
            className="md:col-span-3 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#171717] dark:bg-[#F5C542] text-white dark:text-[#171717] text-xs font-ui font-semibold hover:bg-neutral-800 dark:hover:bg-[#eab82f] disabled:opacity-50 cursor-pointer"
          >
            <MailPlus className="w-3.5 h-3.5 text-[#F5C542] dark:text-[#171717]" />
            {sendingInvite ? 'Saving Invite...' : 'Send Invitation'}
          </button>
        </form>

        {notice && (
          <div className="mt-4 px-3.5 py-2.5 border border-[#171717] dark:border-[#F5C542] bg-[#F5C542]/20 text-xs font-ui text-[#171717] dark:text-[#F5F5F0]">
            {notice}
          </div>
        )}
      </section>

      {/* Active Team Directory */}
      <section className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A]">
        <div className="px-6 py-4 border-b border-[#E5E5E5] dark:border-[#2D2D2A] flex items-center justify-between">
          <h2 className="font-hand text-2xl font-semibold text-[#171717] dark:text-[#F5F5F0]">
            Studio Roster
          </h2>
          <span className="font-ui text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            {roster.length} {roster.length === 1 ? 'member' : 'members'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5E5E5] dark:border-[#2D2D2A] bg-[#F5F5F0] dark:bg-[#141412] font-ui text-[11px] text-neutral-500 dark:text-neutral-400">
                <th className="py-3 px-6 font-medium">Member</th>
                <th className="py-3 px-4 font-medium">Email</th>
                <th className="py-3 px-4 font-medium">Role</th>
                <th className="py-3 px-4 font-medium text-right">Active Models</th>
                <th className="py-3 px-4 font-medium">Access</th>
                {isOwner && <th className="py-3 px-6 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFE9] dark:divide-[#252522] text-sm">
              {roster.map((member) => {
                const isSelf = member.uid === currentMember.uid;
                const roleLabel =
                  member.role === 'owner'
                    ? 'Owner'
                    : member.role === 'manager'
                      ? 'Manager'
                      : '3D Modeler';

                return (
                  <tr key={member.uid} className="hover:bg-[#FAFAF7] dark:hover:bg-[#20201D]">
                    <td className="py-3.5 px-6">
                      <div className="font-medium text-[#171717] dark:text-[#F5F5F0]">
                        {member.displayName}
                        {isSelf && (
                          <span className="ml-2 font-ui text-[11px] text-neutral-400 dark:text-neutral-500">
                            (You)
                          </span>
                        )}
                      </div>
                      {member.specialty && (
                        <div className="text-xs text-neutral-500 dark:text-neutral-400">
                          {member.specialty}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-ui text-xs text-neutral-600 dark:text-neutral-400">
                      {memberEmails[member.uid] || '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      {isOwner && !isSelf && member.role !== 'owner' ? (
                        <select
                          value={member.role}
                          onChange={(e) =>
                            void handleRoleChange(member, e.target.value as 'manager' | 'modeler')
                          }
                          aria-label={`Change role for ${member.displayName}`}
                          className="px-2.5 py-1 bg-[#F5F5F0] dark:bg-[#141412] border border-[#E5E5E5] dark:border-[#2D2D2A] font-ui text-xs text-[#171717] dark:text-[#F5F5F0] cursor-pointer"
                        >
                          <option value="modeler">3D Modeler</option>
                          <option value="manager">Manager</option>
                        </select>
                      ) : (
                        <span className="font-ui text-xs font-medium text-[#171717] dark:text-[#F5F5F0]">
                          {roleLabel}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-ui text-xs tabular-nums text-right text-[#171717] dark:text-[#F5F5F0]">
                      {assignedCount(member.uid)}
                    </td>
                    <td className="py-3.5 px-4 font-ui text-xs">
                      <span
                        className={
                          member.active
                            ? 'text-emerald-800 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }
                      >
                        {member.active ? 'Active' : 'Paused'}
                      </span>
                    </td>
                    {isOwner && (
                      <td className="py-3.5 px-6 text-right">
                        {!isSelf && member.role !== 'owner' && (
                          <span className="inline-flex gap-4">
                          <button
                            type="button"
                            onClick={() => void handleToggleActive(member)}
                            className="inline-flex items-center gap-1.5 font-ui text-xs text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0] cursor-pointer"
                          >
                            {member.active ? (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                Pause
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                Restore
                              </>
                            )}
                          </button>
                          <button type="button" disabled={removing} onClick={() => void removeAccess(member)}
                            aria-label={'Remove ' + member.displayName}
                            className="inline-flex items-center gap-1 text-xs text-red-700 dark:text-red-400 cursor-pointer">
                            <Trash2 className="size-3.5" /> Remove
                          </button>
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {isOwner && invitesReady && detached.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer">Old profiles without an accepted invitation ({detached.length})</summary>
          <p className="my-2">Remove these leftover records before sending a fresh invitation.</p>
          {detached.map(m => <button type="button" className="block py-1 text-red-700 dark:text-red-400 cursor-pointer"
            key={m.uid} disabled={removing} onClick={() => void removeAccess(m)}>
            Remove old profile · {memberEmails[m.uid] || m.displayName}
          </button>)}
        </details>
      )}

      {/* Invitations Ledger */}
      <section className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A]">
        <div className="px-6 py-4 border-b border-[#E5E5E5] dark:border-[#2D2D2A] flex items-center justify-between">
          <h2 className="font-hand text-2xl font-semibold text-[#171717] dark:text-[#F5F5F0]">
            Invitations
          </h2>
          <span className="font-ui text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            {invites.filter((i) => i.status === 'pending').length} pending
          </span>
        </div>

        {invites.length === 0 ? (
          <div className="p-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
            No invitations sent yet. Add a teammate&apos;s Google email above to grant access.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E5E5] dark:border-[#2D2D2A] bg-[#F5F5F0] dark:bg-[#141412] font-ui text-[11px] text-neutral-500 dark:text-neutral-400">
                  <th className="py-3 px-6 font-medium">Invited Email</th>
                  <th className="py-3 px-4 font-medium">Assigned Role</th>
                  <th className="py-3 px-4 font-medium">Invited By</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Created</th>
                  <th className="py-3 px-6 font-medium text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEFE9] dark:divide-[#252522] text-sm">
                {invites.map((inv) => {
                  const canManageInvite = inv.status === 'accepted'
                    ? isOwner && inv.acceptedBy !== currentMember.uid
                    : isOwner || inv.role === 'modeler';
                  return (
                    <tr key={inv.id} className="hover:bg-[#FAFAF7] dark:hover:bg-[#20201D]">
                      <td className="py-3 px-6 font-ui text-xs text-[#171717] dark:text-[#F5F5F0]">
                        {inv.email}
                      </td>
                      <td className="py-3 px-4 font-ui text-xs text-neutral-700 dark:text-neutral-300">
                        {inv.role === 'manager' ? 'Manager' : '3D Modeler'}
                      </td>
                      <td className="py-3 px-4 text-xs text-neutral-600 dark:text-neutral-400">
                        {inv.invitedByName}
                      </td>
                      <td className="py-3 px-4 font-ui text-xs">
                        <span
                          className={
                            inv.status === 'accepted'
                              ? 'text-emerald-800 dark:text-emerald-400'
                              : inv.status === 'revoked'
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-[#171717] dark:text-[#F5C542] font-semibold'
                          }
                        >
                          {inv.status === 'pending'
                            ? 'Pending'
                            : inv.status === 'accepted'
                              ? 'Accepted'
                              : 'Revoked'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-ui text-xs text-neutral-500 dark:text-neutral-400">
                        {formatTimestamp(inv.createdAt)}
                      </td>
                      <td className="py-3 px-6 text-right">
                        {canManageInvite && (
                          <div className="inline-flex items-center gap-3 font-ui text-xs">
                            {inv.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => void handleRevokeInvite(inv.id)}
                                className="text-neutral-600 dark:text-neutral-400 hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                              >
                                Revoke
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={removing}
                              onClick={() => void removeAccess(undefined, inv)}
                              aria-label={`Delete invite for ${inv.email}`}
                              className="text-neutral-400 hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
