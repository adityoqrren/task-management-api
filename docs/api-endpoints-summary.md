# API Endpoints Summary (Verified Outputs)

This document provides a summary of the newly added/modified endpoints along with actual, verified input payloads and output responses from the test environment.

---

## 1. Project Retrieval with Description Field

Existing project retrieval endpoints have been updated to return the recently added `description` field.

### POST /api/projects (Create Project)
* **Headers**: `Authorization: Bearer <token>`
* **Input Payload**:
```json
{
  "name": "Stats & Recent Project",
  "description": "Real verified description"
}
```
* **Verified Response (201 Created)**:
```json
{
  "status": "success",
  "message": "project has been created",
  "data": {
    "projectId": "dc135aa4-7618-4a23-9a8e-235289143b8e",
    "name": "Stats & Recent Project",
    "description": "Real verified description"
  }
}
```

### GET /api/projects (List Projects)
* **Headers**: `Authorization: Bearer <token>`
* **Verified Response (200 OK)**:
```json
{
  "status": "success",
  "data": [
    {
      "projectId": "dc135aa4-7618-4a23-9a8e-235289143b8e",
      "name": "Stats & Recent Project",
      "description": "Real verified description",
      "role": "LEADER",
      "createdAt": "2026-06-22T14:07:27.393Z",
      "updatedAt": "2026-06-22T14:07:27.393Z"
    }
  ],
  "pagination": {
    "total": 1,
    "page": 1,
    "totalPages": 1,
    "limit": 0,
    "hasPrev": false,
    "hasNext": false
  }
}
```

### GET /api/projects/:id (Get Project Details)
* **Headers**: `Authorization: Bearer <token>`
* **Verified Response (200 OK)**:
```json
{
  "status": "success",
  "data": {
    "owner": "e93da8f1-8e32-4780-81b0-a639c6caee69",
    "projectId": "dc135aa4-7618-4a23-9a8e-235289143b8e",
    "name": "Stats & Recent Project",
    "description": "Real verified description",
    "createdAt": "2026-06-22T14:07:27.393Z",
    "updatedAt": "2026-06-22T14:07:27.393Z"
  }
}
```

---

## 2. Project Statistics

### GET /api/projects/:id/statistics
Returns the counts of active tasks in a project grouped by status (`TODO`, `IN_PROGRESS`, `DONE`).

* **Headers**: `Authorization: Bearer <token>`
* **Verified Response (200 OK)**:
```json
{
  "status": "success",
  "projectId": "dc135aa4-7618-4a23-9a8e-235289143b8e",
  "statistics": {
    "totalTasks": 3,
    "todo": 1,
    "inProgress": 1,
    "done": 1
  }
}
```

---

## 3. Recent Tasks

### GET /api/projects/:id/tasks/recent?limit=n
Returns the last `n` active tasks in a project, ordered by `updatedAt` descending.

* **Headers**: `Authorization: Bearer <token>`
* **Query Parameters**: `limit=2`
* **Verified Response (200 OK)**:
```json
{
  "status": "success",
  "totalRecent": 2,
  "data": [
    {
      "taskId": "70aeded6-98a9-4300-8e64-f6ba6531d716",
      "projectId": "dc135aa4-7618-4a23-9a8e-235289143b8e",
      "project": {
        "id": "dc135aa4-7618-4a23-9a8e-235289143b8e",
        "name": "Stats & Recent Project"
      },
      "title": "Real Task One Updated",
      "description": "",
      "picId": null,
      "completed": false,
      "status": "TODO",
      "priority": "MEDIUM",
      "startDate": "2026-06-22T14:07:27.447Z",
      "dueDate": null
    },
    {
      "taskId": "13847b0b-7b23-4153-868c-059b1265c1ab",
      "projectId": "dc135aa4-7618-4a23-9a8e-235289143b8e",
      "project": {
        "id": "dc135aa4-7618-4a23-9a8e-235289143b8e",
        "name": "Stats & Recent Project"
      },
      "title": "Real Task Three",
      "description": "",
      "picId": null,
      "completed": true,
      "status": "DONE",
      "priority": "MEDIUM",
      "startDate": "2026-06-22T14:07:27.516Z",
      "dueDate": null
    }
  ]
}
```

---

## 4. Dashboard Statistics

### GET /api/dashboard/statistics
Returns summary statistics for the currently authenticated user, including the number of active projects, assigned uncompleted tasks, tasks due soon (within 3 days), and overdue tasks.

* **Headers**: `Authorization: Bearer <token>`
* **Verified Response (200 OK)**:
```json
{
  "status": "success",
  "statistics": {
    "projects": 1,
    "assignedTasks": 3,
    "dueSoon": 1,
    "overdue": 1
  }
}
```

---

## 5. Task Due Date Filtering

Allows filtering task lists based on due date criteria (`dueSoon` or `overdue`).
- `dueSoon`: Tasks with a due date within 3 days from now, but not in the past (`dueDate >= now` AND `dueDate <= now + 3 days`).
- `overdue`: Tasks where the due date has already passed (`dueDate < now`).

### GET /api/tasks/me?dueFilter=dueSoon
* **Headers**: `Authorization: Bearer <token>`
* **Query Parameters**: `dueFilter=dueSoon`
* **Verified Response (200 OK)**:
```json
{
  "status": "success",
  "data": [
    {
      "taskId": "b91ff301-5fc5-4c2e-bfd7-3adcc13def58",
      "projectId": "3b9e846a-d60e-460a-a5b1-2677d4c803db",
      "project": {
        "id": "3b9e846a-d60e-460a-a5b1-2677d4c803db",
        "name": "Due Filter Project"
      },
      "title": "Task C",
      "description": "",
      "picId": "7ffeed0f-c734-4034-8b1e-50d5c884e3f7",
      "completed": false,
      "status": "TODO",
      "priority": "MEDIUM",
      "startDate": "2026-06-28T10:42:38.000Z",
      "dueDate": "2026-06-30T10:42:38.000Z"
    }
  ],
  "pagination": {
    "total": 1,
    "page": 1,
    "totalPages": 1,
    "limit": 0,
    "hasPrev": false,
    "hasNext": false
  }
}
```

### GET /api/projects/:id/tasks?dueFilter=overdue
* **Headers**: `Authorization: Bearer <token>`
* **Query Parameters**: `dueFilter=overdue`
* **Verified Response (200 OK)**:
```json
{
  "status": "success",
  "data": [
    {
      "taskId": "18f8e4e9-e33a-4e78-a83d-3b7c9ad1d0b1",
      "projectId": "3b9e846a-d60e-460a-a5b1-2677d4c803db",
      "project": {
        "id": "3b9e846a-d60e-460a-a5b1-2677d4c803db",
        "name": "Due Filter Project"
      },
      "title": "Task A",
      "description": "",
      "picId": "7ffeed0f-c734-4034-8b1e-50d5c884e3f7",
      "completed": false,
      "status": "TODO",
      "priority": "MEDIUM",
      "startDate": "2026-06-28T10:42:38.000Z",
      "dueDate": "2026-06-23T10:42:38.000Z"
    },
    {
      "taskId": "e458319a-9e73-4530-8bb1-21c64d85e78a",
      "projectId": "3b9e846a-d60e-460a-a5b1-2677d4c803db",
      "project": {
        "id": "3b9e846a-d60e-460a-a5b1-2677d4c803db",
        "name": "Due Filter Project"
      },
      "title": "Task B",
      "description": "",
      "picId": "7ffeed0f-c734-4034-8b1e-50d5c884e3f7",
      "completed": false,
      "status": "TODO",
      "priority": "MEDIUM",
      "startDate": "2026-06-28T10:42:38.000Z",
      "dueDate": "2026-06-28T09:42:38.000Z"
    }
  ],
  "pagination": {
    "total": 2,
    "page": 1,
    "totalPages": 1,
    "limit": 0,
    "hasPrev": false,
    "hasNext": false
  }
}
```

---

## 6. Task Counts for Authenticated User

### GET /api/tasks/me/counts
Returns summary metrics for all active tasks assigned to the currently authenticated user (`deletedAt: null`).

* **Headers**: `Authorization: Bearer <token>`
* **Verified Response (200 OK)**:
```json
{
  "status": "success",
  "counts": {
    "all": 4,
    "todo": 2,
    "inProgress": 1,
    "dueSoon": 1,
    "overdue": 1,
    "done": 1
  }
}
```

---

## 7. Project lastActivityAt Tracking and Sorting

### GET /api/projects?sortBy=lastActivityAt&order=desc
Returns projects sorted by their latest activity timestamp (`lastActivityAt`), which is automatically updated upon mutations to the project, its members, or its tasks.

* **Headers**: `Authorization: Bearer <token>`
* **Verified Response (200 OK)**:
```json
{
  "status": "success",
  "data": [
    {
      "projectId": "66f3606e-e9da-4623-a751-6cdf39330844",
      "name": "Project Alpha",
      "description": null,
      "role": "LEADER",
      "createdAt": "2026-06-28T16:02:19.026Z",
      "updatedAt": "2026-06-28T16:02:22.106Z",
      "lastActivityAt": "2026-06-28T16:02:22.104Z"
    },
    {
      "projectId": "e4c5490f-ad50-4640-a715-e0d04474a03f",
      "name": "Project Beta",
      "description": null,
      "role": "LEADER",
      "createdAt": "2026-06-28T16:02:20.556Z",
      "updatedAt": "2026-06-28T16:02:20.556Z",
      "lastActivityAt": "2026-06-28T16:02:20.556Z"
    }
  ],
  "pagination": {
    "total": 2,
    "page": 1,
    "totalPages": 1,
    "limit": 0,
    "hasPrev": false,
    "hasNext": false
  }
}
```


---

## 8. Project Ownership Transfer

Transfers project ownership to another active member. `memberId` is a `ProjectMembers.id` (not a `Users.id`).
Only the current project owner can call this endpoint. The previous owner becomes an inactive `MEMBER`,
the new owner becomes `LEADER`, unfinished task assignments are released, and `DONE` assignments are preserved.

### PATCH /api/projects/:id/owner
* **Headers**: `Authorization: Bearer <token>`
* **Input Payload**:
```json
{
  "memberId": "b1ed9d23-9259-415f-9382-26a53b7c5541"
}
```
* **Verified Response (200 OK)**:
```json
{
  "status": "success",
  "message": "project ownership has been transferred",
  "data": {
    "projectId": "09b0fc5b-448d-42d1-b2a5-64cf00f55d59",
    "previousOwnerId": "88727bcc-79b4-45f0-b3f4-a060a4ee3f3e",
    "previousOwnerMemberId": "f1eb2b46-3f49-4047-a7e5-bc803d117732",
    "newOwnerId": "36e5dd19-0468-4427-b7ce-8f8887136b9d",
    "newOwnerMemberId": "b1ed9d23-9259-415f-9382-26a53b7c5541",
    "releasedTaskCount": 4
  }
}
```

* **Verified Error (400 Bad Request)** — self-transfer:
```json
{
  "status": "fail",
  "message": "You cannot transfer ownership to yourself"
}
```

* **Verified Error (403 Forbidden)** — archived project:
```json
{
  "status": "fail",
  "message": "PROJECT_ARCHIVED: project is read-only"
}
```

* **Verified Error (409 Conflict)** — concurrent transfer loser:
```json
{
  "status": "fail",
  "message": "OWNER_TRANSFER_CONFLICT: project ownership changed by another request"
}
```

Full guide: `docs/project-owner-transfer-api-guide.md`. Event contract: `docs/project-owner-transfer-events.md`.

---

## 9. Team Workload Management

Returns member task distribution and per-status task counts for a project in one response.
Only non-archived, non-deleted tasks are counted. Active members always appear (even with zero
tasks); inactive members appear only when they retain `DONE` tasks. Unassigned tasks are a separate
bucket. Archived and soft-deleted projects are unavailable.

### GET /api/projects/:projectId/workload
* **Headers**: `Authorization: Bearer <token>`
* **Permission**: active project `LEADER` or `MEMBER`
* **Verified Response (200 OK)**:
```json
{
  "status": "success",
  "data": {
    "distribution": {
      "totalTasks": 8,
      "members": [
        {
          "memberId": "183e1d71-4e89-4dae-9fda-d4c50cbd65b0",
          "name": "WL Active One 71402983",
          "taskCount": 4,
          "percentage": 50
        },
        {
          "memberId": "72ad2216-ced9-4d78-a7fb-1fb90e622440",
          "name": "WL Inactive Done 71402983",
          "taskCount": 1,
          "percentage": 12.5
        },
        {
          "memberId": "6c05682e-d2bd-4a2f-a952-6a057be81361",
          "name": "WL Leader 71402983",
          "taskCount": 0,
          "percentage": 0
        },
        {
          "memberId": "cc61c6f3-2e76-472b-a2bb-5af03109e656",
          "name": "WL No Tasks 71402983",
          "taskCount": 0,
          "percentage": 0
        }
      ],
      "unassigned": {
        "taskCount": 3,
        "percentage": 37.5
      }
    },
    "status": {
      "members": [
        {
          "memberId": "183e1d71-4e89-4dae-9fda-d4c50cbd65b0",
          "name": "WL Active One 71402983",
          "todo": 2,
          "inProgress": 1,
          "done": 1
        },
        {
          "memberId": "72ad2216-ced9-4d78-a7fb-1fb90e622440",
          "name": "WL Inactive Done 71402983",
          "todo": 0,
          "inProgress": 0,
          "done": 1
        },
        {
          "memberId": "6c05682e-d2bd-4a2f-a952-6a057be81361",
          "name": "WL Leader 71402983",
          "todo": 0,
          "inProgress": 0,
          "done": 0
        },
        {
          "memberId": "cc61c6f3-2e76-472b-a2bb-5af03109e656",
          "name": "WL No Tasks 71402983",
          "todo": 0,
          "inProgress": 0,
          "done": 0
        }
      ],
      "unassigned": {
        "todo": 1,
        "inProgress": 1,
        "done": 1
      }
    }
  }
}
```

* **Verified Error (403 Forbidden)** — outsider:
```json
{
  "status": "fail",
  "message": "User is not a member of this project"
}
```

* **Verified Error (403 Forbidden)** — archived project:
```json
{
  "status": "fail",
  "message": "PROJECT_ARCHIVED: workload is only available for active projects"
}
```

* **Verified Error (404 Not Found)** — soft-deleted project:
```json
{
  "status": "fail",
  "message": "Project is not found"
}
```

Full guide: `docs/team-workload-management-api-guide.md`.

---

## 10. Tag User in Task Comments

Task comments accept an optional `mentions` array. Each entry references a user by `userId` and the
position of the literal `@username` inside the comment content (zero-based, `startIndex` inclusive,
`endIndex` exclusive). The API validates offsets, the mention text and active project membership,
stores one row per occurrence in `TaskCommentMentions`, and publishes `task.comment.mentioned` after
commit. Editing replaces the mention set, revokes notifications of removed users, and leaves
unchanged mentions untouched. Comment reads include `mentions`, and `GET /api/projects/:id/members`
supports `search` + `activeOnly` for autocomplete.

### POST /api/tasks/:taskId/comments
* **Headers**: `Authorization: Bearer <token>`
* **Input Payload**:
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
* **Verified Response (201 Created)** — abridged, see the guide for the full block:
```json
{
  "status": "success",
  "message": "comment created",
  "data": {
    "id": "09b24de5-68b4-476a-a2eb-e9193e7328c1",
    "taskId": "a42c02a8-bf42-41b4-8456-d91399367a3c",
    "content": "@cmbob40482800 please check this. Also @cmbob40482800 and @cmalice40482800, can you review the API?",
    "user": {
      "id": "3d959b0e-b1a2-4565-98a6-2516467a3711",
      "name": "Comment Mention author 40482800",
      "username": "cmauthor40482800",
      "email": "cm_author_40482800@test.local"
    },
    "mentions": [
      { "userId": "dde6ca36-db12-4658-946e-e5a5052d8256", "username": "cmbob40482800", "startIndex": 0, "endIndex": 14 },
      { "userId": "dde6ca36-db12-4658-946e-e5a5052d8256", "username": "cmbob40482800", "startIndex": 39, "endIndex": 53 },
      { "userId": "a9ef3af4-c975-4d45-9f24-795e8c0915c2", "username": "cmalice40482800", "startIndex": 58, "endIndex": 74 }
    ]
  }
}
```
The comment author is always returned as `user`; `GET /comments` returns `id`, `name`, `username`, while
create/edit also include `email`.

* **Verified Error (400 Bad Request)** — inactive/non-member, wrong offset text, duplicate offset:
```json
{ "status": "fail", "message": "MENTION_USER_NOT_ACTIVE_MEMBER: cmoutsider40482800 is not an active member of this project" }
```
```json
{ "status": "fail", "message": "MENTION_TEXT_MISMATCH: mention at index 0 must match @cmbob40482800" }
```
```json
{ "status": "fail", "message": "MENTION_DUPLICATE_OFFSET: more than one mention starts at index 0" }
```

### PATCH /api/tasks/:taskId/comments/:commentId (edit time restriction)

Only the original comment owner can edit, and only while the backend current time is before
`TaskComments.createdAt + 10 minutes`. Editing never changes `createdAt`, so the deadline is not
reset. Requests at or after the deadline return HTTP 403 with `status: "fail"`,
`code: "COMMENT_EDIT_WINDOW_EXPIRED"`, and message `"The comment editing period has expired."`.

An edit attempt after the 10-minute window changes nothing (content, mention rows, mention
notifications, project `lastActivityAt`) and publishes no events. Authorization middleware and Zod
body validation run before the deadline check, so non-owner edits keep the existing 403 error shape
(without `code`) and malformed bodies still return 400. Reads and comment deletion are not
restricted by the edit window; a comment whose editable time has expired stays readable and can
still be deleted by its owner or a project leader. `createdAt` remains the reference field returned
to clients. No schema or migration change
is required. Verified on 2026-12-14 with `verify_comment_edit_time_restriction.js` (8/8 checks
passed); full request/response examples: `docs/task-comment-edit-time-restriction-api-guide.md`.

### Mention avatars
`mentions[].profilePicture` is a ready-to-use presigned storage URL (valid 1 hour), not the R2 object
key, and is `null` when the mentioned user has no photo. The same user mentioned twice in one comment
gets the same URL; each object key is signed only once per request. Verified (2026-12-09) with Bob's
avatar set to `test/mentions/bob_40482800.png`:

```json
{
  "userId": "dde6ca36-db12-4658-946e-e5a5052d8256",
  "username": "cmbob40482800",
  "profilePicture": "https://task-management-files.fa128a149324158cc60dccba844f289e.r2.cloudflarestorage.com/test/mentions/bob_40482800.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=098262ae62f89e8f1b17d3178233c876%2F20261209%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261209T182124Z&X-Amz-Expires=3600&X-Amz-Signature=93c42428ca099e198451483038b6d08bc7f03f8474c8ae5daade1b131be35f89&X-Amz-SignedHeaders=host&x-amz-checksum-mode=ENABLED&x-id=GetObject",
  "startIndex": 0,
  "endIndex": 14
}
```

### GET /api/projects/:id/members?search=&activeOnly=true
Returns active members whose `username` or `name` contains `search`, for mention autocomplete.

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
      "role": "MEMBER",
      "isActive": true,
      "joinedAt": "2026-12-09T18:21:23.778Z"
    }
  ]
}
```

### GET /api/notifications (response change)

Notification responses now include two additional fields, because mention revocation is persisted on
the row:

| New field | Type | Meaning |
|---|---|---|
| `commentId` | `string \| null` | Comment that produced a mention notification; `null` for non-mention types |
| `revokedAt` | `string \| null` | When the notification was revoked; `null` while it is valid |

`GET /api/notifications` excludes revoked rows, and `GET /api/notifications/unread-count` no longer
counts them. `PATCH /api/notifications/:id/read` and `PATCH /api/notifications/read-all` ignore
revoked rows (marking a revoked notification as read returns 404, mark-all-read skips them).
Internal notification columns (`eventId`, `recipientId`) are not returned. `actorId` stays in the
response so clients can resolve the actor's current profile (the `message` only has a creation-time
name snapshot).

* **Headers**: `Authorization: Bearer <token>`
* **Verified Response (200 OK)** — relevant row from a mention notification:

```json
{
  "id": "14bacc40-32f3-48f8-8d89-967b16f10fcc",
  "type": "task.comment.mentioned",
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

* **Verified Response (200 OK)** — `GET /api/notifications/unread-count` (shape unchanged, Alice before removal):

```json
{ "status": "success", "data": { "count": 2 } }
```

Alice's count was `2` before she was removed from the comment and `1` afterwards; the revoked
mention notification disappeared from her list and from the unread count. The full before/after
payloads are in `docs/task-comment-mentions-api-guide.md` section 6.

Full guide: `docs/task-comment-mentions-api-guide.md`. Event contract:
`docs/task-comment-mentioned-event.md`. Verification: **16/16 checks passed** on 2026-12-09.
