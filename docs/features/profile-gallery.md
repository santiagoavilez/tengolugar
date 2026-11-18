# Public profile, gallery, photos and sharing

## What it does

The barber edits the public name, contact, address, presentation and avatar. They can add work photos and download images that advertise their booking link. Existing reservation location snapshots do not change when the profile address changes.

## Flow

1. `/agenda/pagina` -> PageContainer -> `account.me` displays the public-page hub. `/agenda/perfil` -> ProfileContainer -> ProfileSummary or ProfileEditForm.
2. `account.editProfile` validates any changed WhatsApp proof. Account service/repository updates account and professional in one transaction. Blank optional bio/shop name clears the stored field.
3. PhotoUpload or GalleryPicker uses useSignedUpload: validate image -> shrink in browser -> `account.signPhotoUpload` or `gallery.signUpload` -> upload directly to Cloudinary -> attach public id with `account.updatePhoto` or `gallery.add`.
4. GalleryGrid renders `gallery.list`. Remove calls gallery service/repository to delete professional_photo and enqueue photo_deletion in one transaction. Avatar replacement similarly swaps professional.photoPublicId and queues the old owned file.
5. After commit, PhotoDeletionsPort.flush destroys the Cloudinary file and clears the queue. Daily cron retries pending deletions.
6. `/agenda/compartir` -> ShareContainer/ShareKit previews private image route handlers for a story and QR poster. `/{slug}` reads the profile/gallery and exposes only the public projection.

```mermaid
sequenceDiagram
  participant UI as Photo picker
  participant API as Account / Gallery API
  participant C as Cloudinary
  participant DB as Postgres
  UI->>API: Request signed upload params
  API-->>UI: Signature and owned public id
  UI->>C: Direct image upload
  C-->>UI: public_id
  UI->>API: Attach image / replace avatar
  API->>DB: Persist reference; queue detached file atomically
  API->>C: Destroy queued old image
  API->>DB: Clear queue on success
  Note over DB,C: Failed destroy stays queued for cron
```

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

Gallery queries/removal filter accountId and professionalId from context. Profile ids come from Clerk context. The browser gets a signed public id and API key, never Cloudinary API secret. Signature includes format, folder and incoming transform. Services validate owned prefixes before attaching/deleting. Public image ids are public content, not credentials. Share-image routes are private and resolve the signed-in account; the QR points to the public slug, not a reservation token.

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

[Map](../map.md), [onboarding](onboarding.md), [public booking](public-booking.md), [Maps setup](../google-maps-setup.md), [account ADR](../adr/0003-accounts-individual-and-shop.md).
