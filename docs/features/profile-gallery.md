# Public profile, gallery, photos and sharing

## In plain words

The barber changes the public presentation, contact details and location without changing the permanent booking address. Photos upload directly from the browser to image storage, then the app attaches them to the profile or gallery. Removing a photo hides it from the page after the database change, even if deleting the remote file must be retried later. Share images and a QR poster advertise the public booking page, never a client's private reservation.

## What it does

The barber edits the public name, contact, address, presentation and avatar. They can add work photos and download images that advertise their booking link. Existing reservation location snapshots do not change when the profile address changes.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Open My page"] --> B{"Edit details, photos or share?"}
B -->|Details| C["Edit profile; verify changed phone if required"]
C --> D{"Save accepted?"}
D -->|No| C
D -->|Yes| A
B -->|Photos| E["Pick and upload image"]
E --> F{"Upload and attachment succeed?"}
F -->|No| G["See error and retry"]
G --> E
F -->|Yes| H["See photo on public page"]
H --> I["Remove photo if no longer wanted"]
I --> J["Reference removed; remote cleanup may retry later"]
B -->|Share| K["Preview or download story and QR poster"]
```

### Implementation trace

1. The public-page hub and profile editor read the signed-in account. The edit-profile action, `account.editProfile`, verifies a changed phone when required and updates business and barber together; empty optional presentation fields clear their stored value.

2. The browser checks and shrinks images, asks for an upload signature, uploads directly to Cloudinary, then attaches the returned owned reference through the avatar or gallery action. The server still checks ownership before accepting the reference.

3. Removing gallery work or replacing an owned avatar detaches the reference and enqueues the old file in one transaction. The cleanup contract, `PhotoDeletionsPort`, tries remote deletion after commit, with daily retry if it fails.

4. The sharing screen renders downloadable story and QR-poster images from private route handlers. The public page only reads the allowed public profile and gallery projection.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Profile or gallery picker
  participant Router as Account or gallery router
  participant Service as Account or gallery service
  participant Repository as Account or gallery repository
  participant DB as Postgres
  participant Photos as Cloudinary
  participant Deletion as Photo deletion service

UI->>Router: Request signed upload
Router->>Service: Signed-in non-demo user
Service-->>UI: Owned upload parameters
UI->>Photos: Direct upload
alt Upload fails
  UI->>UI: Show error and retry
else Uploaded
  UI->>Router: Attach image reference
  Router->>Service: Check prefix and gallery limit
  alt Invalid prefix, duplicate or cap
    Service-->>UI: Refuse attachment
  else Valid
    Service->>Repository: Insert reference or replace avatar
    Repository->>DB: Commit reference and any old owned-file queue entry
    Service-->>UI: Refresh stored image
  end
end
UI->>Router: Remove gallery image
Router->>Service: Scoped image id
Service->>Repository: Remove and enqueue owned file
Repository->>DB: One transaction
alt Missing or foreign row
  Service-->>UI: Not found
else Detached
  Service->>Deletion: Flush queue entry
  Deletion->>Photos: Destroy file
  alt Delete or queue clear fails
    Deletion-->>Service: Keep queued for daily retry
  else File gone
    Deletion->>DB: Clear queue through repository
  end
  Service-->>UI: Photo removed from gallery
end
```

Source trace: `packages/api/src/modules/gallery/gallery.service.ts`, `packages/api/src/modules/gallery/gallery.repository.ts`, `packages/api/src/modules/photo-deletion/photo-deletion.service.ts`, `packages/api/src/modules/account/account.service.ts`.

## Photo deletion queue lifecycle

A queue row represents a detached owned file, not a deleted gallery item waiting to come back. The reference removal and enqueue commit together. Remote deletion and queue clearing happen afterwards; even a file already absent counts as successfully destroyed. Unattached uploads are outside this queue.

```mermaid
stateDiagram-v2
state "Image referenced by profile or gallery" as Attached
state "Detached file queued" as Queued
state "File gone and queue cleared" as Gone
Attached --> Queued: Remove gallery image or replace owned avatar
Queued --> Gone: Destroy succeeds and queue clear commits
Queued --> Queued: Storage or clear failure
Queued --> Queued: Cron retries within batch and stops on failure
```

| Transition                                 | Source evidence                                                                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gallery detach and enqueue atomically      | `packages/api/src/modules/gallery/gallery.repository.ts:80`                                                                                       |
| Avatar replace and enqueue atomically      | `packages/api/src/modules/account/account.repository.ts:237`                                                                                      |
| Flush to cleared or keep queued on failure | `packages/api/src/modules/photo-deletion/photo-deletion.service.ts:18`; `packages/api/src/modules/photo-deletion/photo-deletion.repository.ts:20` |
| Daily bounded retry                        | `packages/api/src/modules/photo-deletion/photo-deletion.service.ts:34`                                                                            |

## Key files

| File                                                                   | Role                                                           |
| ---------------------------------------------------------------------- | -------------------------------------------------------------- |
| `apps/nextjs/src/app/agenda/_components/page-hub/page-container.tsx`   | Profile/public-link hub.                                       |
| `apps/nextjs/src/app/agenda/_components/profile-container.tsx`         | Read/edit mode; avatar save on upload; refresh/error handling. |
| `apps/nextjs/src/app/agenda/_components/gallery/gallery-container.tsx` | Gallery queries, add/remove/sign mutations and refresh.        |
| `apps/nextjs/src/lib/uploads/use-signed-upload.ts`                     | Shared upload/retry state.                                     |
| `apps/nextjs/src/lib/uploads/shrink-image.ts`                          | Client resize with original-file fallback.                     |
| `apps/nextjs/src/lib/uploads/cloudinary-upload.ts`                     | Multipart upload using signed params.                          |
| `packages/api/src/lib/photo-upload.ts`                                 | Owned folder, signing, image formats/transform and destroy.    |
| `packages/api/src/modules/account/account.repository.ts`               | Atomic profile edit and avatar row-lock/queue.                 |
| `packages/api/src/modules/gallery/gallery.service.ts`                  | Gallery prefix validation, cap and duplicate error.            |
| `packages/api/src/modules/gallery/gallery.repository.ts`               | Gallery reference and deletion queue transaction.              |
| `packages/api/src/modules/photo-deletion/photo-deletion.service.ts`    | Non-throwing flush and oldest-first retry batch.               |
| `apps/nextjs/src/app/agenda/_components/share/share-kit.tsx`           | Story and poster previews/download names.                      |
| `apps/nextjs/src/app/agenda/compartir/estado/route.tsx`                | 1080x1920 story PNG.                                           |
| `apps/nextjs/src/app/agenda/compartir/poster/route.tsx`                | 1240x1754 poster PNG with public-link QR.                      |

## Business rules and limits

Rule anchors: `packages/api/src/lib/photo-upload.ts:43`, `packages/api/src/modules/gallery/gallery.service.ts:11`.

- Slug cannot be edited after onboarding. Name/location/contact can change; edit synchronizes account/professional name.
- Gallery nominal maximum is 12. Count-then-insert is not serialized; the code explicitly accepts two parallel uploads reaching 13. Public ids are unique to prevent duplicate references within the gallery table.
- Gallery accepts only `{folder}/professionals/{clerkUserId}/gallery/` ids. Avatar attachment checks the broader owned user prefix. Default folder is dev if not configured; random upload suffix uses 8 bytes.
- Signed formats: jpg,jpeg,png,webp,heic. Signed incoming transform is `c_limit,h_2000,w_2000`. The browser also shrinks larger images to a 2000-pixel longest side as JPEG quality 0.85; decode failure returns the original.
- Client size check after shrink is 10 x 1024 x 1024 bytes. Signed params cap stored dimensions/formats, not HTTP upload byte size; provider limits apply too.
- Cloudinary destroy wait is 5000 ms and invalidates CDN. "not found" counts as successful deletion. Retry batch is at most 20 files, oldest first; stop at first failure.
- Gallery/public photos are newest-first. Empty gallery renders no work-photo strip. Poster output is the existing A4-at-150-dpi shortcut, not a PDF.

## Edge cases and failure handling

A failed DB save never deletes the old avatar. A failed remote delete never restores a removed gallery row; the queue survives. Same-avatar replacement and assets outside the caller's prefix are not queued. Upload failure offers retry; avatar attachment failure resets the picker to the stored image. It does not eagerly destroy the unattached new upload because the server save may still finish. Abandoned/unattached uploads are not covered by this deletion queue and can remain in storage. Demo mutations are refused; expired access prevents attachment/editing even though the protected avatar-sign endpoint can still mint a signature.

## Security and tenant isolation notes

Gallery queries/removal filter business ownership id (`accountId`) and barber ownership id (`professionalId`) from context. Profile ids come from Clerk context. The browser gets a signed public id and API key, never Cloudinary API secret. Signature includes format, folder and incoming transform. Services validate owned prefixes before attaching/deleting. Public image ids are public content, not credentials. Share-image routes are private and resolve the signed-in account; the QR points to the public slug, not a reservation token.

## Tests that cover it

- `packages/api/src/modules/gallery/__tests__/gallery.service.test.ts`
- `packages/api/src/modules/gallery/__tests__/gallery.repository.integration.test.ts`
- `packages/api/src/modules/photo-deletion/__tests__/photo-deletion.service.test.ts`
- `packages/api/src/modules/account/__tests__/account.repository.integration.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/profile-container.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/gallery-container.test.tsx`
- `apps/nextjs/src/lib/uploads/__tests__/use-signed-upload.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/share-page.test.tsx`
- `apps/nextjs/e2e/gallery.spec.ts`

## Related ADRs/docs

Changed-phone verification uses the [code and proof lifecycles](phone-verification.md#verification-code-lifecycle) with signup storage.

[Map](../map.md), [onboarding](onboarding.md), [public booking](public-booking.md), [Maps setup](../google-maps-setup.md), [account ADR](../adr/0003-accounts-individual-and-shop.md).
