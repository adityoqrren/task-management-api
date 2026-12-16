# Project Ownership Transfer Events (API → Workers)

This document describes the domain event the API emits when project ownership is transferred through
`PATCH /api/projects/:id/owner`. It exists so the activity-log and notification workers implement the
same contract.

> **Verification status:** verified end-to-end on **2026-11-30** with
> `verify_project_owner_transfer.js` — **16/16 checks passed**, including activity-log persistence,
> notification recipients, and idempotent redelivery. The activity-log and notification workers must
> be running for the persistence checks.
> Captured output: `scratch/project-owner-transfer-captured.json`. UUIDs below are historical
> examples; each run creates new temporary ids.

The API only **publishes** this event to the RabbitMQ topic exchange `domain-events`. The workers
consume it and persist `ActivityLogs` and `Notifications`. See `readme.md` for the event-driven
architecture.

---

## Event envelope

All events use the standard envelope:

```json
{
  "id": "event-<generated-id>",
  "type": "<event-type>",
  "actorId": "<user-id>",
  "occurredAt": "<ISO-8601>",
  "payload": {}
}
```

The business-rules document calls the id `eventId`; in the message it is `id`, and it is what
`ActivityLogs.eventId` stores.

## Event type

| Type | Emitted when | Logged? | Notify? |
|---|---|---|---|
| `project.owner_transferred` | The current project owner transfers ownership to another active member | Yes | Yes — all active members except the previous owner |

The API does **not** emit `project.member.deactivated` as part of a transfer (that event would notify
the previous owner, who is the actor).

## Payload

```json
{
  "projectId": "<project-id>",
  "projectName": "<project-name>",
  "previousOwnerId": "<previous-owner-user-id>",
  "newOwnerId": "<new-owner-user-id>",
  "previousOwnerMemberId": "<ProjectMembers.id>",
  "newOwnerMemberId": "<ProjectMembers.id>",
  "releasedTaskCount": 4
}
```

- `actorId === payload.previousOwnerId`.
- `previousOwnerMemberId` / `newOwnerMemberId` are membership row ids, **not** user ids.
- `releasedTaskCount` counts released `TODO` / `IN_PROGRESS` assignments across active, archived, and
  soft-deleted tasks. `DONE` assignments are never released or counted.

### Verified event sample

```json
{
  "id": "event-9fa9a42a-2f11-40e2-99fe-a4929ca89450",
  "type": "project.owner_transferred",
  "actorId": "88727bcc-79b4-45f0-b3f4-a060a4ee3f3e",
  "occurredAt": "2026-11-29T18:56:37.199Z",
  "payload": {
    "projectId": "09b0fc5b-448d-42d1-b2a5-64cf00f55d59",
    "projectName": "Owner Transfer 78592756",
    "previousOwnerId": "88727bcc-79b4-45f0-b3f4-a060a4ee3f3e",
    "newOwnerId": "36e5dd19-0468-4427-b7ce-8f8887136b9d",
    "previousOwnerMemberId": "f1eb2b46-3f49-4047-a7e5-bc803d117732",
    "newOwnerMemberId": "b1ed9d23-9259-415f-9382-26a53b7c5541",
    "releasedTaskCount": 4
  }
}
```

Publishing happens only after the ownership-transfer transaction commits.

---

## Activity-log mapping

| `ActivityLogs` field | Value |
|---|---|
| `eventId` | `event.id` |
| `type` | `project.owner_transferred` |
| `actorId` | `event.actorId` (previous owner) |
| `targetUserId` | `payload.newOwnerId` |
| `entityType` | `"project"` |
| `entityId` | `payload.projectId` |
| `entityTitle` | `payload.projectName` |
| `projectId` | `payload.projectId` |
| `projectName` | `payload.projectName` |
| `taskId` | `null` |
| `createdAt` | `event.occurredAt` |

The activity-log worker writes this row with an idempotent `upsert` on `eventId`, so a redelivered
event never creates a duplicate.

### Verified activity-log row

```json
{
  "id": "88edec02-be41-4d04-ba1d-eb5f65458856",
  "eventId": "event-9fa9a42a-2f11-40e2-99fe-a4929ca89450",
  "type": "project.owner_transferred",
  "actorId": "88727bcc-79b4-45f0-b3f4-a060a4ee3f3e",
  "targetUserId": "36e5dd19-0468-4427-b7ce-8f8887136b9d",
  "entityType": "project",
  "entityId": "09b0fc5b-448d-42d1-b2a5-64cf00f55d59",
  "entityTitle": "Owner Transfer 78592756",
  "projectId": "09b0fc5b-448d-42d1-b2a5-64cf00f55d59",
  "projectName": "Owner Transfer 78592756",
  "taskId": null,
  "message": "Owner Transfer owner transferred ownership of project \"Owner Transfer 78592756\" to Owner Transfer newowner (4 task assignment(s) released).",
  "createdAt": "2026-11-29T18:56:37.209Z"
}
```

---

## Notification recipients

| Event type | Who receives a notification | How the worker resolves them |
|---|---|---|
| `project.owner_transferred` | All **active** members of the project except the previous owner | Existing `resolveArchiveRecipients({ projectId, actorId })` (active memberships minus the actor) |

Rules:

- The new owner always receives a notification; the worker uses a dedicated "You are now the owner"
  message for them.
- Other active members receive one generic notification.
- The previous owner (actor) is never notified. They are also inactive after the commit, so the
  membership lookup excludes them twice.
- Inactive members are never notified.
- Each recipient receives at most one notification per event. `Notifications` enforces
  `UNIQUE(eventId, recipientId)` and the worker uses `skipDuplicates`.

### Verified notifications

```json
[
  {
    "id": "11f7bade-98a2-4551-a45e-5eb7db569a8c",
    "eventId": "event-9fa9a42a-2f11-40e2-99fe-a4929ca89450",
    "type": "project.owner_transferred",
    "recipientId": "36e5dd19-0468-4427-b7ce-8f8887136b9d",
    "actorId": "88727bcc-79b4-45f0-b3f4-a060a4ee3f3e",
    "title": "Project Ownership Transferred",
    "message": "You are now the owner of project \"Owner Transfer 78592756\". 4 task assignment(s) from the previous owner were released.",
    "entityType": "project",
    "entityId": "09b0fc5b-448d-42d1-b2a5-64cf00f55d59",
    "projectId": "09b0fc5b-448d-42d1-b2a5-64cf00f55d59",
    "isRead": false,
    "createdAt": "2026-11-29T18:56:37.206Z"
  },
  {
    "id": "a0cf6e97-50da-4199-8c78-ed92c3a34228",
    "eventId": "event-9fa9a42a-2f11-40e2-99fe-a4929ca89450",
    "type": "project.owner_transferred",
    "recipientId": "00be158b-1dc5-41ea-88da-e2f31f50c27e",
    "actorId": "88727bcc-79b4-45f0-b3f4-a060a4ee3f3e",
    "title": "Project Ownership Transferred",
    "message": "Ownership of project \"Owner Transfer 78592756\" was transferred to a new owner. 4 task assignment(s) from the previous owner were released.",
    "entityType": "project",
    "entityId": "09b0fc5b-448d-42d1-b2a5-64cf00f55d59",
    "projectId": "09b0fc5b-448d-42d1-b2a5-64cf00f55d59",
    "isRead": false,
    "createdAt": "2026-11-29T18:56:37.211Z"
  }
]
```

In the run:

- `36e5dd19-0468-4427-b7ce-8f8887136b9d` was the new owner → owner-specific message.
- `00be158b-1dc5-41ea-88da-e2f31f50c27e` was another active member → generic message.
- The previous owner and the deactivated member had zero notifications for the event.

---

## Previous-owner confirmation email (`email.queue`)

This is **not** a domain event and is **not** created by the activity-log or notification workers.
The API sends it directly after the transfer commits, because the previous owner is the actor and is
intentionally excluded from notifications.

- Queue: `email.queue` (direct queue, not the `domain-events` topic exchange).
- Producer: `src/queue/emailProducer.js` → `sendEmailMessage(payload)`.
- Payload contract (consumed by the existing email worker):

```json
{
  "to": "<previous-owner-email>",
  "subject": "Project Ownership Transferred",
  "text": "Hello <previous owner name>, ... Project ID: <project-id> Transferred at: <ISO-8601>"
}
```

- Body content: project name, new owner name and email, released assignment count, project id, and
  the transfer timestamp. It explicitly states the change was made from the previous owner's account,
  so a user who forgot the action gets a clear record of it.
- Delivery is at-most-once at the API level and retried by the existing email worker
  (`email.retry.queue` → `email.dlq` on exhaustion). In development the worker logs instead of
  sending SMTP mail.
- Verified by `tests/projectOwnerTransfer.test.js` (payload, recipient, timing relative to the
  transaction). The E2E run confirms the transfer still succeeds with the email queued.

---

## Worker routing

Both workers already bind `project.#` on the `domain-events` exchange, so `project.owner_transferred`
arrives without any binding change.

- Activity-logs worker: handler `src/handlers/projectOwnerTransferred.js`, persisted via
  `upsertLog` (idempotent on `eventId`).
- Notification worker: handler `src/handlers/projectOwnerTransferred.js`, using
  `resolveArchiveRecipients` + `createNotificationsForRecipients`.

Restart both workers after changing the handlers — they run with plain `node`, not a watcher.

---

## Verification

Run only after the API, RabbitMQ, PostgreSQL, Redis, and both workers are running:

```powershell
$env:VERIFY_WORKERS="true"
node --env-file=.env.dev verify_project_owner_transfer.js
```

The script creates temporary users, a project, members, and six tasks (active/archived/soft-deleted,
`TODO`/`IN_PROGRESS`/`DONE`), then:

1. verifies the transfer endpoint and its rejection cases;
2. captures `project.owner_transferred` from RabbitMQ and asserts the payload contract;
3. asserts the committed `Projects` / `ProjectMembers` / `Tasks` state;
4. waits for both workers and asserts the `ActivityLogs` row and the two `Notifications` rows;
5. republishes the same event id to prove no duplicate log or notification is created;
6. runs two concurrent transfers to prove exactly one succeeds;
7. writes `scratch/project-owner-transfer-captured.json` and removes the temporary data.
