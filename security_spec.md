# Security Specification & Payload-First TDD — The Pacific Building

## 1. Data Invariants
1. **CMS & Public Directory Integrity**: `siteConfig`, `floors`, `suites`, and `amenities` are readable for public showcase display, but ONLY verified `admin` (bootstrapped `pavel@thepacificbuilding.com` or Admin-granted role) and `management` (for floors/suites/amenities/handbook) can mutate them.
2. **Zero Self-Assigned Privilege Escalation**: A user creating their own `/users/{userId}` document may ONLY assign `role: 'tenant'` and `department: 'Tenant'` unless they are the verified bootstrapped admin (`pavel@thepacificbuilding.com`) or hold a matching verified `/roleGrants/{grantId}` issued by an Admin. Users may never escalate their own `role` during profile updates.
3. **PII Isolation**: `/users/{userId}` contains personal emails and phone numbers; `get` is restricted strictly to the profile owner or verified Admin/Management. `list` queries on PII/operational collections enforce `resource.data` ownership/visibility or token-verified staff checks without `get()`/`exists()` inside `allow list`.
4. **Immutable Authorship & Server Time Integrity**: `createdAt`, `updatedAt` must equal `request.time`. Ownership fields (`submittedByUid`, `bookedByUid`, `employeeUid`, `createdByUid`) must equal `request.auth.uid` on create and remain immutable on update.
5. **Path Variable Hardening & Strict Field Allowlisting**: Every single-document target checks `isValidId(...)`. Every create checks `keys().hasAll(...) && keys().hasOnly(...)` and every update enforces `affectedKeys().hasOnly(...)` alongside the entity validation helper.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Role Escalation on Create (`/users/{uid}`)**: `{ uid: attackerUid, email: "attacker@example.com", displayName: "Attacker", role: "admin", department: "Management", createdAt: serverTimestamp, updatedAt: serverTimestamp }` -> MUST DENY.
2. **Role Escalation on Update (`/users/{uid}`)**: `{ role: "management", updatedAt: serverTimestamp }` -> MUST DENY.
3. **Ghost Shadow Field Injection (`/serviceRequests/{id}`)**: Valid payload + `isApprovedOverride: true` -> MUST DENY.
4. **Email Spoofing Without Verification**: `request.auth.token.email == "pavel@thepacificbuilding.com"` with `email_verified: false` -> MUST DENY.
5. **PII Blanket Read (`/users/{otherUid}`)**: Non-admin user reading another user's profile -> MUST DENY.
6. **ID Poisoning (`/floors/{1500_char_id}`)**: Document ID > 128 chars or invalid chars -> MUST DENY.
7. **Timestamp Forgery (`/timeEntries/{id}`)**: `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> MUST DENY.
8. **Cross-Employee Time Clock Tampering (`/timeEntries/{otherId}`)**: Employee A updating Employee B's `totalHours` -> MUST DENY.
9. **Terminal Status Bypass (`/serviceRequests/{id}`)**: Non-admin tenant updating a `closed` ticket -> MUST DENY.
10. **CMS Defacement (`/siteConfig/main`)**: Non-admin tenant updating `heroHeadline` -> MUST DENY.
11. **Unbounded Array Resource Exhaustion (`/floors/{id}`)**: `highlights` array with 25 elements -> MUST DENY (`size() <= 10`).
12. **Client-Delegated List Scraping (`/users` or `/timeEntries`)**: Non-owner listing another employee's `timeEntries` -> MUST DENY.
