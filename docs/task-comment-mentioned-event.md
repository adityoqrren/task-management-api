# Task Comment Mentioned Event (API → Workers)

This document describes the domain event emitted when a task comment is created or edited with
mentions. It exists so the notification worker implements the same contract as the API.

The API publishes to the RabbitMQ topic exchange `domain-events`. The notification worker consumes
the event and persists `Notifications` rows.

> **Verification status:** verified end-to-end on **2026-12-09** with
> `verify_task_comment_mentions.js` — **16/16 checks passed**, including the stale-event check.
> Captured data: `scratch/task-comment-mentions-captured.json`.

## Event envelope

```json
{
  "id": "event-<generated-id>",
  "type": "task.comment.mentioned",
  "actorId": "<comment-author-user-id>",
  "occurredAt": "<ISO-8601>",
  "payload": {}
}
```

## When it is emitted

| Operation | Endpoint | Emitted when |
|---|---|---|
| Create comment | `POST /api/tasks/:taskId/comments` | The comment was created and the mention set is not empty |
| Edit comment | `PATCH /api/tasks/:taskId/comments/:commentId` | The comment update transaction committed and the new mention set is not empty |

The event is published **after** the database transaction commits. If the mention set is empty, no
event is published. `task.comment.created` / `task.comment.updated` are still published for the
activity-log worker.

## Payload

```json
{
  "commentId": "<comment-id>",
  "taskId": "<task-id>",
  "taskTitle": "<task-title>",
  "projectId": "<project-id>",
  "projectName": "<project-name>",
  "commentOwnerId": "<comment-author-user-id>",
  "actorName": "<comment-author-display-name>",
  "commentPreview": "<first 100 characters of the comment>",
  "mentionedUserIds": ["<unique-user-id>", "<unique-user-id>"]
}
```

| Field | Description |
|---|---|
| `commentId` | `TaskComments.id` of the comment |
| `taskId` / `taskTitle` | Owning task |
| `projectId` / `projectName` | Owning project |
| `commentOwnerId` | Author of the comment |
| `actorName` | Display name of the author, used in the notification message |
| `commentPreview` | Truncated comment content, for display only |
| `mentionedUserIds` | Unique mentioned `Users.id` in the current mention set. May include the author; the worker removes it. Duplicates are already collapsed. |

Mention positions (`startIndex`, `endIndex`) are **not** part of the event; the worker reads the
current mention rows from the database.

## Notification rules

| Rule | Behavior |
|---|---|
| Recipient source | Current `TaskCommentMentions` rows for `commentId`, not `payload.mentionedUserIds` |
| Unique recipient | One notification per recipient per comment operation |
| Repeated mention | A user mentioned twice receives one notification |
| Self mention | The author is never notified about their own comment |
| Non-member / inactive member | No notification; the worker checks `ProjectMembers.isActive` |
| Unchanged mention on edit | No new notification |
| Removed mention on edit | Existing notification is revoked (`revokedAt` set), not deleted |
| Re-added mention on a later edit | A new notification row is allowed |
| Stale RabbitMQ event | Worker re-reads the database and revokes recipients that are no longer mentioned |
| Duplicate delivery | `(eventId, recipientId)` unique constraint + existing-row check keep it idempotent |

## Stored notification

| Notifications field | Value |
|---|---|
| `type` | `task.comment.mentioned` |
| `entityType` | `task` |
| `entityId` | `payload.taskId` |
| `commentId` | `payload.commentId` (used for revocation and future comment highlighting) |
| `projectId` | `payload.projectId` |
| `title` | `New Mention` |
| `message` | `<actorName> mentioned you in a comment on task "<taskTitle>" in project "<projectName>".` |
| `revokedAt` | `null` while the mention exists; set when the mention is removed or the comment is deleted |

## Worker processing flow

1. Load `TaskComments` by `payload.commentId`. If it no longer exists, stop (comment deleted).
2. Load current `TaskCommentMentions` rows for the comment.
3. Keep recipients that are still active members of `payload.projectId` and differ from `actorId`.
4. Revoke valid mention notifications of this comment whose recipient is no longer in that set.
5. Skip recipients that already have a valid (`revokedAt = null`) mention notification for this comment.
6. Create the remaining notifications (`createManyAndReturn` with `skipDuplicates`) and publish each
   one to `notifications:user:<userId>` over Redis.

## Revocation and read APIs

- Revoked rows stay in the `Notifications` table.
- `GET /api/notifications`, `GET /api/notifications/unread-count`,
  `PATCH /api/notifications/:id/read`, and `PATCH /api/notifications/read-all` ignore revoked rows.
- Deleting a comment revokes all of its mention notifications inside the delete transaction.

## Verification

Run only after the API, RabbitMQ, PostgreSQL, Redis, and the notification worker are running:

```powershell
node --env-file=.env.dev verify_task_comment_mentions.js
```

The script creates temporary users and a project, exercises the mention endpoints, asserts the
persisted mention rows and notifications, checks revocation flows, publishes a stale event, writes
captured data to `scratch/task-comment-mentions-captured.json`, and cleans up.
