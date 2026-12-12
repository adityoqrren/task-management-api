# Task Comment Mentions API Guide (Verified)

Adds `@username` mentions to task comments. Comment content stays plain text; mentions are stored
as separate `TaskCommentMentions` rows and identified by `mentionedUserId`, so a username change is
always reflected from the `Users` table.

> **Verification status:** verified end-to-end on **2026-12-09** with
> `verify_task_comment_mentions.js` — **16/16 checks passed** (API + PostgreSQL + RabbitMQ + Redis +
> notification worker). Every JSON block below is copied from
> `scratch/task-comment-mentions-captured.json` produced by that run.

---

## Endpoint summary

| Method | Endpoint | Guard | Body / Query | Notes |
|---|---|---|---|---|
| `GET` | `/api/tasks/:taskId/comments` | active `LEADER` / `MEMBER` | `cursor`, `limit` | Every comment includes `mentions` |
| `POST` | `/api/tasks/:taskId/comments` | active `LEADER` / `MEMBER` | `content`, optional `mentions[]` | Validates offsets, `@username` text and active membership |
| `PATCH` | `/api/tasks/:taskId/comments/:commentId` | comment owner | `content`, optional `mentions[]` | Full replacement of the mention set; revokes removed mentions |
| `DELETE` | `/api/tasks/:taskId/comments/:commentId` | comment owner or `LEADER` | — | Revokes all mention notifications for the comment |
| `GET` | `/api/projects/:id/members` | active `LEADER` / `MEMBER` | optional `search`, `activeOnly` | Autocomplete source for mention suggestions |
| `GET` | `/api/notifications` | authenticated | `cursor`, `limit` | Excludes revoked rows; each row now includes `commentId` and `revokedAt` |
| `GET` | `/api/notifications/unread-count` | authenticated | — | Revoked notifications are excluded (response shape unchanged) |

Mention entry:

| Field | Type | Rule |
|---|---|---|
| `userId` | string | `Users.id` of the mentioned user |
| `username` | string | Current username of that user |
| `name` | string | Current display name |
| `profilePicture` | string \| null | Ready-to-use presigned storage URL (valid 1 hour), or `null` when the user has no photo. Repeated mentions of the same user share the same URL and the object is signed once per request |
| `startIndex` | integer | Zero-based, inclusive |
| `endIndex` | integer | Exclusive; `content.slice(startIndex, endIndex)` must equal `@<username>` |

Offsets refer to the **trimmed content that gets stored** (the API trims `content`). Maximum 50
mentions per comment; duplicate `startIndex` is rejected; the same user may appear more than once.

---

## 1. Create a comment with mentions

`POST /api/tasks/a42c02a8-bf42-41b4-8456-d91399367a3c/comments`

**Input:**

```json
{
  "content": "@cmbob40482800 please check this. Also @cmbob40482800 and @cmalice40482800, can you review the API?",
  "mentions": [
    { "userId": "dde6ca36-db12-4658-946e-e5a5052d8256", "startIndex": 0, "endIndex": 14 },
    { "userId": "dde6ca36-db12-4658-946e-e5a5052d8256", "startIndex": 39, "endIndex": 53 },
    { "userId": "a9ef3af4-c975-4d45-9f24-795e8c0915c2", "startIndex": 58, "endIndex": 74 }
  ]
}
```

**Verified response (HTTP 201):**

```json
{
  "status": "success",
  "message": "comment created",
  "data": {
    "id": "09b24de5-68b4-476a-a2eb-e9193e7328c1",
    "taskId": "a42c02a8-bf42-41b4-8456-d91399367a3c",
    "userId": "3d959b0e-b1a2-4565-98a6-2516467a3711",
    "content": "@cmbob40482800 please check this. Also @cmbob40482800 and @cmalice40482800, can you review the API?",
    "createdAt": "2026-12-09T18:21:24.160Z",
    "updatedAt": "2026-12-09T18:21:24.160Z",
    "user": {
      "id": "3d959b0e-b1a2-4565-98a6-2516467a3711",
      "name": "Comment Mention author 40482800",
      "username": "cmauthor40482800",
      "email": "cm_author_40482800@test.local"
    },
    "mentions": [
      {
        "id": "18a5f1e9-b9cd-4e41-92f0-c9bb8af86f7d",
        "userId": "dde6ca36-db12-4658-946e-e5a5052d8256",
        "username": "cmbob40482800",
        "name": "Comment Mention bob 40482800",
        "profilePicture": "https://task-management-files.fa128a149324158cc60dccba844f289e.r2.cloudflarestorage.com/test/mentions/bob_40482800.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=098262ae62f89e8f1b17d3178233c876%2F20261209%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261209T182124Z&X-Amz-Expires=3600&X-Amz-Signature=93c42428ca099e198451483038b6d08bc7f03f8474c8ae5daade1b131be35f89&X-Amz-SignedHeaders=host&x-amz-checksum-mode=ENABLED&x-id=GetObject",
        "startIndex": 0,
        "endIndex": 14
      },
      {
        "id": "80fea9fa-bf1d-494a-bf53-48bedc90bbe4",
        "userId": "dde6ca36-db12-4658-946e-e5a5052d8256",
        "username": "cmbob40482800",
        "name": "Comment Mention bob 40482800",
        "profilePicture": "https://task-management-files.fa128a149324158cc60dccba844f289e.r2.cloudflarestorage.com/test/mentions/bob_40482800.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=098262ae62f89e8f1b17d3178233c876%2F20261209%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261209T182124Z&X-Amz-Expires=3600&X-Amz-Signature=93c42428ca099e198451483038b6d08bc7f03f8474c8ae5daade1b131be35f89&X-Amz-SignedHeaders=host&x-amz-checksum-mode=ENABLED&x-id=GetObject",
        "startIndex": 39,
        "endIndex": 53
      },
      {
        "id": "63746135-9f3b-4e2e-ac66-e07a06faf62e",
        "userId": "a9ef3af4-c975-4d45-9f24-795e8c0915c2",
        "username": "cmalice40482800",
        "name": "Comment Mention alice 40482800",
        "profilePicture": null,
        "startIndex": 58,
        "endIndex": 74
      }
    ]
  }
}
```

The repeated mention of Bob is stored as two rows, both pointing at the same `userId`. The author is
returned as `user` with `id`, `name`, `username`, and `email`.

---

## 2. List comments (mentions included)

`GET /api/tasks/a42c02a8-bf42-41b4-8456-d91399367a3c/comments?limit=10`

**Verified response (HTTP 200):**

```json
{
  "status": "success",
  "data": [
    {
      "id": "09b24de5-68b4-476a-a2eb-e9193e7328c1",
      "taskId": "a42c02a8-bf42-41b4-8456-d91399367a3c",
      "userId": "3d959b0e-b1a2-4565-98a6-2516467a3711",
      "content": "@cmbob40482800 please check this. Also @cmbob40482800 and @cmalice40482800, can you review the API?",
      "createdAt": "2026-12-09T18:21:24.160Z",
      "updatedAt": "2026-12-09T18:21:24.160Z",
      "user": {
        "id": "3d959b0e-b1a2-4565-98a6-2516467a3711",
        "name": "Comment Mention author 40482800",
        "username": "cmauthor40482800"
      },
      "mentions": [
        {
          "id": "18a5f1e9-b9cd-4e41-92f0-c9bb8af86f7d",
          "userId": "dde6ca36-db12-4658-946e-e5a5052d8256",
          "username": "cmbob40482800",
          "name": "Comment Mention bob 40482800",
          "profilePicture": "https://task-management-files.fa128a149324158cc60dccba844f289e.r2.cloudflarestorage.com/test/mentions/bob_40482800.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=098262ae62f89e8f1b17d3178233c876%2F20261209%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261209T182124Z&X-Amz-Expires=3600&X-Amz-Signature=93c42428ca099e198451483038b6d08bc7f03f8474c8ae5daade1b131be35f89&X-Amz-SignedHeaders=host&x-amz-checksum-mode=ENABLED&x-id=GetObject",
          "startIndex": 0,
          "endIndex": 14
        },
        {
          "id": "80fea9fa-bf1d-494a-bf53-48bedc90bbe4",
          "userId": "dde6ca36-db12-4658-946e-e5a5052d8256",
          "username": "cmbob40482800",
          "name": "Comment Mention bob 40482800",
          "profilePicture": "https://task-management-files.fa128a149324158cc60dccba844f289e.r2.cloudflarestorage.com/test/mentions/bob_40482800.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=098262ae62f89e8f1b17d3178233c876%2F20261209%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261209T182124Z&X-Amz-Expires=3600&X-Amz-Signature=93c42428ca099e198451483038b6d08bc7f03f8474c8ae5daade1b131be35f89&X-Amz-SignedHeaders=host&x-amz-checksum-mode=ENABLED&x-id=GetObject",
          "startIndex": 39,
          "endIndex": 53
        },
        {
          "id": "63746135-9f3b-4e2e-ac66-e07a06faf62e",
          "userId": "a9ef3af4-c975-4d45-9f24-795e8c0915c2",
          "username": "cmalice40482800",
          "name": "Comment Mention alice 40482800",
          "profilePicture": null,
          "startIndex": 58,
          "endIndex": 74
        }
      ]
    }
  ],
  "pagination": {
    "total": 1,
    "limit": 10,
    "nextCursor": null
  }
}
```

The list response exposes the author as `user` with `id`, `name`, and `username`.

### 2.1 Mention avatars are presigned URLs (verified 2026-12-09)

`profilePicture` is never the raw R2 object key: the API signs it, so the value can be used directly
by the client. In the verified responses above, Bob's avatar key `test/mentions/bob_40482800.png` is
returned as a presigned URL in both of his mention entries, with the **identical** URL and signature
because each object key is signed once per request. Alice has no avatar, so her `profilePicture` is
`null`.

The URL expires after 3600 seconds, so clients should refresh comments instead of caching the URL
longer than that.

---

## 3. Edit a comment (mention set is replaced)

`PATCH /api/tasks/a42c02a8-bf42-41b4-8456-d91399367a3c/comments/09b24de5-68b4-476a-a2eb-e9193e7328c1`

**Input (Bob kept, Alice removed, Charlie added):**

```json
{
  "content": "@cmbob40482800 and @cmcharlie40482800, please review this.",
  "mentions": [
    { "userId": "dde6ca36-db12-4658-946e-e5a5052d8256", "startIndex": 0, "endIndex": 14 },
    { "userId": "c08a9c36-f4cf-47e0-886d-270d79cd9002", "startIndex": 19, "endIndex": 37 }
  ]
}
```

**Verified response (HTTP 200):**

```json
{
  "status": "success",
  "message": "success updating task comment",
  "data": {
    "id": "09b24de5-68b4-476a-a2eb-e9193e7328c1",
    "taskId": "a42c02a8-bf42-41b4-8456-d91399367a3c",
    "userId": "3d959b0e-b1a2-4565-98a6-2516467a3711",
    "content": "@cmbob40482800 and @cmcharlie40482800, please review this.",
    "createdAt": "2026-12-09T18:21:24.160Z",
    "updatedAt": "2026-12-09T18:21:26.047Z",
    "task": {
      "id": "a42c02a8-bf42-41b4-8456-d91399367a3c",
      "title": "Mention Task 40482800",
      "projectId": "171ba3f6-8764-4202-8ddb-e4461aa54cfd",
      "project": {
        "id": "171ba3f6-8764-4202-8ddb-e4461aa54cfd",
        "name": "Comment Mentions 40482800",
        "owner": "3d959b0e-b1a2-4565-98a6-2516467a3711"
      }
    },
    "user": {
      "id": "3d959b0e-b1a2-4565-98a6-2516467a3711",
      "name": "Comment Mention author 40482800",
      "username": "cmauthor40482800",
      "email": "cm_author_40482800@test.local"
    },
    "mentions": [
      {
        "id": "afcfdb63-14e1-4288-9192-0f4963f27c23",
        "userId": "dde6ca36-db12-4658-946e-e5a5052d8256",
        "username": "cmbob40482800",
        "name": "Comment Mention bob 40482800",
        "profilePicture": "https://task-management-files.fa128a149324158cc60dccba844f289e.r2.cloudflarestorage.com/test/mentions/bob_40482800.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=098262ae62f89e8f1b17d3178233c876%2F20261209%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261209T182126Z&X-Amz-Expires=3600&X-Amz-Signature=7f54cc1d9ee5b7ce81ed8b91dee522d69ddba90959e9c9ccd9d56fe9c8d0f1f2&X-Amz-SignedHeaders=host&x-amz-checksum-mode=ENABLED&x-id=GetObject",
        "startIndex": 0,
        "endIndex": 14
      },
      {
        "id": "32f3542f-c7f9-4f08-9e3c-3d87eeb69a5a",
        "userId": "c08a9c36-f4cf-47e0-886d-270d79cd9002",
        "username": "cmcharlie40482800",
        "name": "Comment Mention charlie 40482800",
        "profilePicture": null,
        "startIndex": 19,
        "endIndex": 37
      }
    ]
  }
}
```

Alice's mention rows are gone; her existing notification is revoked (see section 6).

---

## 4. Validation errors (verified messages)

All return HTTP 400 with `"status": "fail"`. These are the exact messages captured during the run:

| Scenario | Message |
|---|---|
| Mentioned user is not a project member | `MENTION_USER_NOT_ACTIVE_MEMBER: cmoutsider40482800 is not an active member of this project` |
| Mentioned user is an inactive member | `MENTION_USER_NOT_ACTIVE_MEMBER: cminactive40482800 is not an active member of this project` |
| Offset points at different text | `MENTION_TEXT_MISMATCH: mention at index 0 must match @cmbob40482800` |
| Two mentions share a start index | `MENTION_DUPLICATE_OFFSET: more than one mention starts at index 0` |

Other possible prefixes: `MENTION_INVALID_PAYLOAD`, `MENTION_TOO_MANY`, `MENTION_INVALID_USER`,
`MENTION_INVALID_OFFSET`, `MENTION_OUT_OF_RANGE`, `MENTION_USER_NOT_FOUND`.

A request without `mentions` (or with `[]`) still works and stores no mentions.

---

## 5. Member autocomplete

`GET /api/projects/171ba3f6-8764-4202-8ddb-e4461aa54cfd/members?search=cmbob40482800&activeOnly=true`

**Verified response (HTTP 200):**

```json
{
  "status": "success",
  "data": [
    {
      "memberId": "271ac08c-27ad-43bd-ab4f-7981203e522b",
      "userId": "dde6ca36-db12-4658-946e-e5a5052d8256",
      "name": "Comment Mention bob 40482800",
      "username": "cmbob40482800",
      "profilePicture": "test/mentions/bob_40482800.png",
      "projectId": "171ba3f6-8764-4202-8ddb-e4461aa54cfd",
      "role": "MEMBER",
      "isActive": true,
      "joinedAt": "2026-12-09T18:21:23.778Z",
      "photoProfile": "https://task-management-files.fa128a149324158cc60dccba844f289e.r2.cloudflarestorage.com/test/mentions/bob_40482800.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=098262ae62f89e8f1b17d3178233c876%2F20261209%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261209T182126Z&X-Amz-Expires=3600&X-Amz-Signature=7f54cc1d9ee5b7ce81ed8b91dee522d69ddba90959e9c9ccd9d56fe9c8d0f1f2&X-Amz-SignedHeaders=host&x-amz-checksum-mode=ENABLED&x-id=GetObject"
    }
  ]
}
```

Searching for the deactivated member with `activeOnly=true` returns:

```json
{
  "status": "success",
  "data": []
}
```

`search` matches `username` OR `name` (case-insensitive); omitting both params keeps the previous
response behavior.

---

## 6. Notification behavior

### 6.1 Notification API response change

Mention revocation is stored on the notification row, so notification rows gained two fields. They are
returned wherever notification rows are returned (`GET /api/notifications`); nothing else in the
response shape changed.

| New field | Type | Meaning |
|---|---|---|
| `commentId` | `string \| null` | Comment behind a mention notification; `null` for other notification types |
| `revokedAt` | `string \| null` | ISO timestamp when the notification was revoked; `null` while valid |

Behavior on the existing endpoints:

| Endpoint | Change |
|---|---|
| `GET /api/notifications` | Returns `commentId` + `revokedAt` on every row; revoked rows are excluded |
| `GET /api/notifications/unread-count` | Response shape unchanged (`{ "count": n }`); revoked rows are not counted |
| `PATCH /api/notifications/:id/read` | Ignores revoked rows (a revoked id is treated as not found) |
| `PATCH /api/notifications/read-all` | Only marks valid rows as read |

### 6.2 Verified payloads

Bob was mentioned twice in the first comment but received exactly **one** notification for that
comment operation. This is the relevant row extracted from the verified `GET /api/notifications`
response (note the new `commentId` and `revokedAt` fields):

```json
{
  "id": "14bacc40-32f3-48f8-8d89-967b16f10fcc",
  "eventId": "event-39330265-0df3-435a-b0da-b20ccd36f97c",
  "type": "task.comment.mentioned",
  "recipientId": "dde6ca36-db12-4658-946e-e5a5052d8256",
  "actorId": "3d959b0e-b1a2-4565-98a6-2516467a3711",
  "title": "New Mention",
  "message": "Comment Mention author 40482800 mentioned you in a comment on task \"Mention Task 40482800\" in project \"Comment Mentions 40482800\".",
  "entityType": "task",
  "entityId": "a42c02a8-bf42-41b4-8456-d91399367a3c",
  "projectId": "171ba3f6-8764-4202-8ddb-e4461aa54cfd",
  "commentId": "cfd3a7d2-e474-478e-92d1-58772b31b4c2",
  "isRead": false,
  "revokedAt": null,
  "createdAt": "2026-12-09T18:21:26.244Z"
}
```

Before the comment edit, Alice's unread count was `2` and her list contained the mention
notification. After Alice was removed from the comment:

`GET /api/notifications/unread-count` → `{ "status": "success", "data": { "count": 1 } }`

`GET /api/notifications` no longer contains the mention row (only the unrelated member-added
notification remains):

```json
{
  "status": "success",
  "data": [
    {
      "id": "2563d0b5-d667-4a10-94a8-f22ec5579c92",
      "eventId": "event-a6a55e47-b964-4f15-b54a-4234ba3caaee",
      "type": "project.member.added",
      "recipientId": "a9ef3af4-c975-4d45-9f24-795e8c0915c2",
      "actorId": "3d959b0e-b1a2-4565-98a6-2516467a3711",
      "title": "Added to Project",
      "message": "You were added to project \"Comment Mentions 40482800\".",
      "entityType": "project",
      "entityId": "171ba3f6-8764-4202-8ddb-e4461aa54cfd",
      "projectId": "171ba3f6-8764-4202-8ddb-e4461aa54cfd",
      "commentId": null,
      "isRead": false,
      "revokedAt": null,
      "createdAt": "2026-12-09T18:21:23.848Z"
    }
  ],
  "pagination": {
    "limit": 50,
    "nextCursor": "2026-12-09T18:21:23.848Z"
  }
}
```

Verified rules:

| Scenario | Result |
|---|---|
| Same user mentioned twice in one operation | 1 notification |
| Self-mention by the author | Mention stored, no notification |
| Edit keeps Bob mentioned | No new Bob notification (same row id) |
| Edit removes Alice | Alice's row keeps its id and gets `revokedAt` set; hidden from list/unread count |
| Later edit re-adds Alice | A new notification row is created and is visible again |
| Stale RabbitMQ event containing a removed user | No notification created |
| Delete comment | All its mention notifications get `revokedAt` set and disappear from the list |

---

## 7. Delete a comment

`DELETE /api/tasks/a42c02a8-bf42-41b4-8456-d91399367a3c/comments/cfd3a7d2-e474-478e-92d1-58772b31b4c2`

**Verified response (HTTP 200):**

```json
{
  "status": "success",
  "message": "comment deleted successfully"
}
```

The comment's mention rows are removed by cascade; its mention notifications stay in the database
with `revokedAt` set.

---

## 8. Published event (verified payload)

`POST` / `PATCH` with at least one mention publishes `task.comment.mentioned` after commit:

```json
{
  "id": "event-74256cf3-c8ac-42ae-a34e-62cf674fe6ec",
  "type": "task.comment.mentioned",
  "actorId": "3d959b0e-b1a2-4565-98a6-2516467a3711",
  "occurredAt": "2026-12-09T18:21:24.185Z",
  "payload": {
    "commentId": "09b24de5-68b4-476a-a2eb-e9193e7328c1",
    "taskId": "a42c02a8-bf42-41b4-8456-d91399367a3c",
    "taskTitle": "Mention Task 40482800",
    "projectId": "171ba3f6-8764-4202-8ddb-e4461aa54cfd",
    "projectName": "Comment Mentions 40482800",
    "commentOwnerId": "3d959b0e-b1a2-4565-98a6-2516467a3711",
    "actorName": "Comment Mention author 40482800",
    "commentPreview": "@cmbob40482800 please check this. Also @cmbob40482800 and @cmalice40482800, can you review the API?",
    "mentionedUserIds": [
      "dde6ca36-db12-4658-946e-e5a5052d8256",
      "a9ef3af4-c975-4d45-9f24-795e8c0915c2"
    ]
  }
}
```

This sample comes from the same verification run as the responses above. Full contract:
`docs/task-comment-mentioned-event.md`.

---

## Notes and limitations

- The API now writes `Notifications.revokedAt` for mention revocation (inside the comment
  transaction); notification creation still belongs to the worker.
- Re-add after removal creates a new notification row; revoked rows are retained.
- Revocation cannot recall a push/email already delivered outside TaskFlow.
- Permanently deleting a task/project cascades comments and mention rows but does not revoke their
  mention notifications; only explicit comment deletion revokes.
- Transactional outbox is not implemented: a crash between commit and publish can lose a mention
  event, but the worker never creates a false notification from a stale event.
- Offsets refer to the trimmed, stored content; the frontend must compute them on the same string it
  sends.
