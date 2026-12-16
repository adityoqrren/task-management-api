# Comment Edit Time Restriction API Guide (Verified)

Applies only to `PATCH /api/tasks/:taskId/comments/:commentId`. Frontend changes are out of scope;
the API behavior and `createdAt` field are ready for a future frontend to compute the same deadline.

> **Verification status:** verified end-to-end on **2026-12-14** with
> `verify_comment_edit_time_restriction.js` — **8/8 checks passed** (API + PostgreSQL + RabbitMQ +
> Redis + notification/activity workers). Re-verified on **2026-12-17** — **8/8 checks passed**.
> Every JSON block below is copied from `scratch/comment-edit-time-restriction-captured.json`
> produced by the 2026-12-14 run.

---

## Rules

- Only the original comment author can edit (existing `checkTaskCommentPermission({ allowCommentOwner: true })` guard).
- The edit window is 10 minutes from `TaskComments.createdAt`, using backend current time.
- Editing is allowed only while `now < createdAt + 10 minutes`; at or after the deadline the request is rejected with HTTP 403.
- Editing never changes `createdAt`, so the deadline is never reset or extended.
- Error response for an edit attempt after the 10-minute edit window:
  `status: "fail"`, `code: "COMMENT_EDIT_WINDOW_EXPIRED"`, `message: "The comment editing period has expired."`.
- Check order: authorization middleware -> Zod body validation -> service deadline check -> atomic guard inside the update transaction.
- An edit attempt after the 10-minute window changes nothing: content, mention rows, mention notifications, project `lastActivityAt`, and published events are all untouched.
- Editing inside the window keeps the existing mention synchronization, notification add/revoke, and event behavior.
- Comment reads (`GET /api/tasks/:taskId/comments`) and deletion (`DELETE /api/tasks/:taskId/comments/:commentId`) are not restricted by the edit window.
- Creating a comment and existing error responses (without `code`) are unchanged.
- No database schema or migration change; `TaskComments.createdAt` already exists.

---

## Endpoint summary

| Method | Endpoint | Guard | Behavior change |
|---|---|---|---|
| `PATCH` | `/api/tasks/:taskId/comments/:commentId` | comment owner + active project member | 10-minute edit window from `createdAt`; an edit attempt after the window returns 403 `COMMENT_EDIT_WINDOW_EXPIRED` |

---

## 1. In-window edit succeeds

`PATCH /api/tasks/53b8cbd4-0c44-4b81-975f-61b4f5732541/comments/f4ac6e25-f199-4d42-98f8-29cb8fb5cf19`

**Input:**

```json
{
  "content": "@cebob68197502 and @cecharlie68197502, please review the update.",
  "mentions": [
    {
      "userId": "1248a64f-8a1e-4d00-9c18-b457b455ed12",
      "startIndex": 0,
      "endIndex": 14
    },
    {
      "userId": "b959707e-cd29-4fe5-b100-d412970b9680",
      "startIndex": 19,
      "endIndex": 37
    }
  ]
}
```

**Verified response (HTTP 200):** `createdAt` stays `2026-12-14T17:09:58.544Z`, content and mentions
are updated from `bob + alice` to `bob + charlie`, removed alice notification is revoked, bob keeps
the same notification, charlie gets a new one, and `task.comment.updated` +
`task.comment.mentioned` events plus the activity log are produced.

```json
{
  "status": "success",
  "message": "success updating task comment",
  "data": {
    "id": "f4ac6e25-f199-4d42-98f8-29cb8fb5cf19",
    "taskId": "53b8cbd4-0c44-4b81-975f-61b4f5732541",
    "userId": "02ab8240-fbca-482c-ba14-0270c1e98f54",
    "content": "@cebob68197502 and @cecharlie68197502, please review the update.",
    "createdAt": "2026-12-14T17:09:58.544Z",
    "updatedAt": "2026-12-14T17:09:59.200Z",
    "user": {
      "id": "02ab8240-fbca-482c-ba14-0270c1e98f54",
      "name": "Comment Edit author 68197502",
      "username": "ceauthor68197502",
      "email": "ce_author_68197502@test.local"
    },
    "mentions": [
      {
        "id": "fb87efb0-cf8f-4c6f-9f9a-336c30b9154c",
        "userId": "1248a64f-8a1e-4d00-9c18-b457b455ed12",
        "username": "cebob68197502",
        "name": "Comment Edit bob 68197502",
        "profilePicture": null,
        "startIndex": 0,
        "endIndex": 14
      },
      {
        "id": "2fe7c52d-e36b-4f97-b0bb-685f1c4528ea",
        "userId": "b959707e-cd29-4fe5-b100-d412970b9680",
        "username": "cecharlie68197502",
        "name": "Comment Edit charlie 68197502",
        "profilePicture": null,
        "startIndex": 19,
        "endIndex": 37
      }
    ]
  }
}
```

---

## 2. Edit attempt after the 10-minute window is rejected with `COMMENT_EDIT_WINDOW_EXPIRED`

`PATCH /api/tasks/53b8cbd4-0c44-4b81-975f-61b4f5732541/comments/5fae1d41-ad88-449f-ba4e-7eabcaaae4cd`

The script-owned comment's `createdAt` was backdated past 10 minutes before this request.

**Input:**

```json
{
  "content": "@cebob68197502 and @cecharlie68197502, expired edit attempt.",
  "mentions": [
    {
      "userId": "1248a64f-8a1e-4d00-9c18-b457b455ed12",
      "startIndex": 0,
      "endIndex": 14
    },
    {
      "userId": "b959707e-cd29-4fe5-b100-d412970b9680",
      "startIndex": 19,
      "endIndex": 37
    }
  ]
}
```

**Verified response (HTTP 403):**

```json
{
  "status": "fail",
  "code": "COMMENT_EDIT_WINDOW_EXPIRED",
  "message": "The comment editing period has expired."
}
```

Verified side effects: the comment's stored content stayed
`"@cebob68197502 and @cealice68197502, original expired comment."`, mention rows stayed
`bob + alice`, alice notification stayed valid, charlie got no notification,
project `lastActivityAt` did not change, no `task.comment.updated` activity log was created, and no
event was published for that comment after the attempt.

---

## 3. Malformed body is still rejected by validation first

`PATCH /api/tasks/53b8cbd4-0c44-4b81-975f-61b4f5732541/comments/5fae1d41-ad88-449f-ba4e-7eabcaaae4cd`

**Input:**

```json
{
  "content": ""
}
```

**Verified response (HTTP 400):** no `code` field, validation runs before the deadline check.

```json
{
  "status": "fail",
  "message": "Validation Error",
  "errors": [
    {
      "path": "body.content",
      "message": "Comment cannot be empty"
    }
  ]
}
```

---

## 4. Editing inside the window does not reset the deadline

`PATCH /api/tasks/53b8cbd4-0c44-4b81-975f-61b4f5732541/comments/74f2054e-065d-4569-8b22-5d6cb4c042a4`

**First edit at ~5 minutes (HTTP 200):**

```json
{
  "content": "first edit inside the window"
}
```

```json
{
  "status": "success",
  "message": "success updating task comment",
  "data": {
    "id": "74f2054e-065d-4569-8b22-5d6cb4c042a4",
    "taskId": "53b8cbd4-0c44-4b81-975f-61b4f5732541",
    "userId": "02ab8240-fbca-482c-ba14-0270c1e98f54",
    "content": "first edit inside the window",
    "createdAt": "2026-12-14T17:05:05.589Z",
    "updatedAt": "2026-12-14T17:10:05.651Z",
    "user": {
      "id": "02ab8240-fbca-482c-ba14-0270c1e98f54",
      "name": "Comment Edit author 68197502",
      "username": "ceauthor68197502",
      "email": "ce_author_68197502@test.local"
    },
    "mentions": []
  }
}
```

**Second edit after the original 10-minute deadline (HTTP 403):**

```json
{
  "content": "second edit after original deadline"
}
```

```json
{
  "status": "fail",
  "code": "COMMENT_EDIT_WINDOW_EXPIRED",
  "message": "The comment editing period has expired."
}
```

---

## 5. Non-owner edit keeps the existing authorization error

`PATCH /api/tasks/53b8cbd4-0c44-4b81-975f-61b4f5732541/comments/6616da28-40df-4059-af77-5d0e8196281f`

**Input:**

```json
{
  "content": "non-owner edit attempt"
}
```

**Verified response (HTTP 403):** no `code` field, shape unchanged.

```json
{
  "status": "fail",
  "message": "You are not authorized to perform this action"
}
```

---

## 6. Comment with expired editable time is still readable

A comment whose 10-minute edit window has passed can still be read normally. The edit restriction
only blocks `PATCH`; it does not hide or remove the comment.

`GET /api/tasks/53b8cbd4-0c44-4b81-975f-61b4f5732541/comments?limit=50`

**Verified response (HTTP 200)** — relevant comment with expired editable time from the list;
content and mentions are unchanged:

```json
{
  "id": "5fae1d41-ad88-449f-ba4e-7eabcaaae4cd",
  "taskId": "53b8cbd4-0c44-4b81-975f-61b4f5732541",
  "userId": "02ab8240-fbca-482c-ba14-0270c1e98f54",
  "content": "@cebob68197502 and @cealice68197502, original expired comment.",
  "createdAt": "2026-12-14T16:59:02.112Z",
  "updatedAt": "2026-12-14T17:10:02.114Z",
  "user": {
    "id": "02ab8240-fbca-482c-ba14-0270c1e98f54",
    "name": "Comment Edit author 68197502",
    "username": "ceauthor68197502"
  },
  "mentions": [
    {
      "id": "2efabb6c-315e-446b-a896-53368138b57b",
      "userId": "1248a64f-8a1e-4d00-9c18-b457b455ed12",
      "username": "cebob68197502",
      "name": "Comment Edit bob 68197502",
      "profilePicture": null,
      "startIndex": 0,
      "endIndex": 14
    },
    {
      "id": "d73d4720-83a5-42b9-821a-47e75341b74b",
      "userId": "c50240c4-480f-49cf-8e43-5fce06f0a2df",
      "username": "cealice68197502",
      "name": "Comment Edit alice 68197502",
      "profilePicture": null,
      "startIndex": 19,
      "endIndex": 35
    }
  ]
}
```

---

## 7. Deleting a comment with expired editable time still succeeds

The 10-minute restriction only applies to editing. Comment deletion keeps its existing rules: the
comment owner can delete their own comment at any time, and a project leader can delete any comment
in the project, regardless of the edit window.

`DELETE /api/tasks/53b8cbd4-0c44-4b81-975f-61b4f5732541/comments/1caec065-3ab8-4005-b6a7-4e1a896094ac`

Verified for both the comment owner and a project leader (deleting another member's comment whose
editable time had expired). Mention notifications are revoked as before and the comment row is
removed.

**Verified response (HTTP 200):**

```json
{
  "status": "success",
  "message": "comment deleted successfully"
}
```
