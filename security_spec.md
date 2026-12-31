# ConnectSphere Security Specification (Phase 0)

## Data Invariants
1. All authenticated write operations require `request.auth != null && request.auth.token.email_verified == true`.
2. Bootstrapped administrator `princepatel12124@gmail.com` must also pass `email_verified == true`.
3. Non-admin self-registration on `/users/{uid}` is strictly locked to `role: 'pending'`, `status: 'pending'`, and `uid == request.auth.uid`.
4. Pending or disabled accounts cannot read or list any business/PII records.
5. Every `companyContacts` link must reference existing `companies/{companyId}` and `contacts/{contactId}` documents on creation.
6. Every subcollection document (`registrations`, `entries`, `payments`, `rows`) must have an existing parent document on creation and immutable parent IDs on update.
7. Every `createdAt`/`updatedAt` timestamp must equal `request.time`.
8. Every `createdBy`/`importedBy`/`actorUid` must equal `request.auth.uid` on creation and stay immutable on update.
9. Commitment `balanceAmount` must equal `committedAmount - receivedAmount`, and all amounts must be non-negative numbers (`amount > 0` for payments).
10. Every `allow list` enforces `resource.data.orgId == 'default'` plus active RBAC membership (no blanket `isSignedIn()` reads).

## Dirty Dozen Adversarial Payloads
1. Unverified spoofed admin email (`email: 'princepatel12124@gmail.com'`, `email_verified: false`) writing to `/admins/{uid}` -> DENIED.
2. Self-elevation on user registration (`role: 'admin'`, `status: 'active'`) by non-bootstrap user -> DENIED.
3. Self-role update (`affectedKeys: ['role']`) by non-admin on own `/users/{uid}` -> DENIED.
4. Shadow field injection (`isVerified: true`) on `/companies/{id}` create -> DENIED.
5. Oversized ID injection (200-char doc ID) on `/contacts/{id}` create -> DENIED.
6. Spoofed `createdBy` UID (`createdBy: 'other-user'`) on `/events/{id}` create -> DENIED.
7. Client-forged `createdAt` timestamp on `/commitments/{id}` create -> DENIED.
8. Negative payment (`amount: -500`) on `/commitments/{id}/payments/{pid}` create -> DENIED.
9. Orphan payment against non-existent commitment ID -> DENIED.
10. Pending user attempting `list` on `/companies` or `/contacts` -> DENIED.
11. Viewer role attempting `update` on `/commitments/{id}` -> DENIED.
12. Value poisoning (`committedAmount: 'not-a-number'`) on `/commitments/{id}` update -> DENIED.
