# MODELBOARD Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Invite-Only Workspace Gate**: No unauthenticated or uninvited user may read or write any `/models`, `/members`, `/memberPrivate`, `/invites`, `/workspace`, or subcollection document.
2. **No Self-Assigned Roles**: A user creating `/members/{uid}` can ONLY receive `role: 'owner'` if they are the verified bootstrapped owner (`email_verified == true`), OR must possess a valid pending `/invites/{inviteId}` matching `request.auth.token.email.lower()` whose `role` matches `incoming().role` and whose `status` transitions atomically to `'accepted'` via `getAfter(...)`.
3. **Strict Role Hierarchy**:
   - Only `owner` can invite `manager`s, change member roles, or revoke/remove members.
   - `owner` and `manager` can create/edit/delete models, upload/reorder/delete references, invite `modeler`s, assign/reassign tasks, request revisions, and approve submissions (`Completed`).
   - `modeler` can claim `Available` tasks (atomic transition `Available` -> `In Progress` assigning `request.auth.uid`), post progress updates on tasks assigned to them (unless `Completed`), submit their assigned task for review (`Under Review`), and post comments.
   - Only `owner` and `manager` can mark a task `Completed`.
4. **Master Gate & Revocable Access**: Every subcollection (`/models/{modelId}/references`, `/updates`, `/activity`) verifies both active membership (`get(/databases/$(database)/documents/members/$(request.auth.uid)).data.active == true`) and existence of the parent `/models/{modelId}` document.
5. **PII Isolation**: Emails are never stored in `/members/{userId}`. Emails reside strictly in `/memberPrivate/{userId}` (readable only by the owning user or Managers/Owner) and `/invites/{inviteId}` (readable only by Managers/Owner or the matching verified invitee).
6. **Terminal State Lock**: Once a `/models/{modelId}` reaches `status == 'Completed'`, Modelers cannot update the model or post new updates. Only Managers/Owner may reopen or modify completed tasks.
7. **Immutable & Server-Time Fields**: `createdAt`, `joinedAt`, `createdBy`, `authorId`, `uploadedBy`, `workspaceId` are immutable after creation; timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Uninvited Member Self-Registration**: Authenticated stranger creates `/members/attackerUid` with `{ role: "owner", active: true, inviteId: "fake" }` -> MUST BE `PERMISSION_DENIED`.
2. **Role Privilege Escalation via Invite Tampering**: Modeler invited with `role: "modeler"` creates `/members/modelerUid` with `role: "manager"` -> MUST BE `PERMISSION_DENIED`.
3. **Spoofed Email Unverified Bootstrap**: User with `email: "ashutoshsinghsuper1234@gmail.com"` and `email_verified: false` creates `/members/spoofUid` -> MUST BE `PERMISSION_DENIED`.
4. **Double-Claim Hijack**: Modeler B attempts to claim `/models/m1` when `status == "In Progress"` and `assignedTo == "modelerA"` -> MUST BE `PERMISSION_DENIED`.
5. **Modeler Self-Approval**: Assigned Modeler updates `/models/m1` to `{ status: "Completed", progress: 100 }` -> MUST BE `PERMISSION_DENIED`.
6. **Terminal State Tampering**: Assigned Modeler updates `progress` on `/models/m1` after `status == "Completed"` -> MUST BE `PERMISSION_DENIED`.
7. **Shadow Field Injection**: Manager updates `/models/m1` with extra ghost field `{ isVerifiedAdmin: true }` -> MUST BE `PERMISSION_DENIED`.
8. **ID Poisoning**: Manager creates `/models/bad$id..with..spaces` (invalid regex / >128 chars) -> MUST BE `PERMISSION_DENIED`.
9. **PII Cross-Read**: Modeler A executes `get` on `/memberPrivate/modelerB` -> MUST BE `PERMISSION_DENIED`.
10. **Orphaned Subcollection Write**: Manager creates `/models/nonexistent_model/references/ref1` -> MUST BE `PERMISSION_DENIED`.
11. **Identity Spoofing on Comment**: Modeler A creates `/models/m1/activity/act1` with `authorId: "managerUid"` or `kind: "approval"` -> MUST BE `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: Manager creates `/models/m2` with backdated `createdAt` (`!= request.time`) -> MUST BE `PERMISSION_DENIED`.
