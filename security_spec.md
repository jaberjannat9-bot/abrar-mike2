# AirTune Firestore Security Specification (Phase 0)

## Data Invariants
1. Every document under `/users/{userId}` belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId`.
2. Users cannot read, list, create, update, or delete any document belonging to another user.
3. No unauthenticated access is permitted anywhere (default-deny catch-all at root).
4. PII (`email`, `displayName`, `photoURL`) lives exclusively in `/users/{userId}` and is readable only by the owner.
5. `uid` and `createdAt` are immutable after document creation.
6. All `create` operations enforce `createdAt == request.time && updatedAt == request.time`. All `update` operations enforce `updatedAt == request.time` and `affectedKeys().hasOnly(...)`.
7. All document IDs match `^[a-zA-Z0-9_\-]+$` with max length 128.
8. Every string field has an explicit `.size()` bound; playlist track lists are bounded to `<= 50` entries.
9. Subcollection operations verify the parent `/users/{userId}` document exists (or is created in the same batch for initial sync using `existsAfter`).

## Dirty Dozen Adversarial Payloads
1. Unauthenticated read of `/users/alice/favorites` -> `PERMISSION_DENIED`.
2. Cross-user read: Bob reads `/users/alice` (PII email leak attempt) -> `PERMISSION_DENIED`.
3. Cross-user write: Bob creates `/users/alice/favorites/track-1` -> `PERMISSION_DENIED`.
4. Unverified email write: Alice with `email_verified: false` writes to `/users/alice` -> `PERMISSION_DENIED`.
5. Identity spoofing: Alice writes `uid: "bob"` inside `/users/alice/favorites/track-1` -> `PERMISSION_DENIED`.
6. Shadow field injection: Alice adds `isAdmin: true` or `isPremium: true` to `/users/alice` -> `PERMISSION_DENIED`.
7. Client timestamp tampering: Alice sends `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
8. Immutable field update: Alice modifies `uid` or `createdAt` on `/users/alice/history/track-1` -> `PERMISSION_DENIED`.
9. Resource poisoning ID: Alice creates doc at `/users/alice/favorites/` + 200-char junk string -> `PERMISSION_DENIED`.
10. Value poisoning: Alice sets `title` to a 5000-char string or boolean -> `PERMISSION_DENIED`.
11. Unbounded array attack: Alice pushes 200 tracks into a playlist's `tracks` array -> `PERMISSION_DENIED`.
12. Invalid source enum: Alice creates a track with `source: "local"` or `source: "evil"` in cloud favorites -> `PERMISSION_DENIED`.
