# Project Ownership Transfer API Guide (Verified)

> **Verification status:** verified against the running development API on **2026-11-30**.
> Test script: `verify_project_owner_transfer.js` — **16/16 checks passed** (run with both workers active).
> The request/response bodies below are real captured output from that run.
> Captured output: `scratch/project-owner-transfer-captured.json`.
> Temporary users, projects, tasks, logs, and notifications were removed by the script; the UUIDs
> below are historical examples.

---

## Purpose

Let the current project owner hand ownership to another active member of the same project.

On success, in one database transaction:

- `Projects.owner` becomes the new owner's user id.
- The new owner's `ProjectMembers` row becomes `role = LEADER` and stays active.
- The previous owner's `ProjectMembers` row becomes `role = MEMBER` and `isActive = false`.
- The previous owner's `TODO` / `IN_PROGRESS` task assignments are released (`assigneeId = null`),
  including assignments on archived and soft-deleted tasks.
- `DONE` assignments are preserved as historical attribution.
- Task archive/delete metadata and project archive/delete metadata are untouched.
- After commit, one `project.owner_transferred` event is published.
  See `docs/project-owner-transfer-events.md`.
- After commit, a confirmation email is queued for the **previous owner** (see below).

No separate `project.member.deactivated` event is emitted by a transfer.

---

## Endpoint

### `PATCH /api/projects/:id/owner`

**Permission:** the authenticated user must be the current `Projects.owner` and an active `LEADER`
member of the project.

**Path parameters:**

| Name | Description |
|---|---|
| `id` | Project id |

**Request body:**

| Name | Type | Required | Description |
|---|---|---|---|
| `memberId` | string | yes | **`ProjectMembers.id` of the new owner — not a `Users.id`** |

> Get the value from `GET /api/projects/:id/members` (the `memberId` field of the target member).

**Request:**

```bash
curl -X PATCH "http://localhost:3000/api/projects/<project-id>/owner" \
  -H "Authorization: Bearer <access-token>" \
  -H "Content-Type: application/json" \
  -d '{"memberId":"<new-owner-project-member-id>"}'
```

**Verified response — 200 OK:**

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

Field semantics:

| Field | Meaning |
|---|---|
| `previousOwnerId` | `Users.id` of the owner before the transfer (also the event `actorId`) |
| `previousOwnerMemberId` | `ProjectMembers.id` of the previous owner in this project |
| `newOwnerId` | `Users.id` of the new owner |
| `newOwnerMemberId` | `ProjectMembers.id` of the new owner |
| `releasedTaskCount` | Number of `TODO` / `IN_PROGRESS` assignments cleared for the previous owner (archived and soft-deleted tasks included; `DONE` never counted) |

---

## Verified before/after behavior

In the verified run, the previous owner had six tasks:

| Task | Status | Lifecycle | After transfer |
|---|---|---|---|
| `88bcfeba-3201-4ec2-8e21-792991e0831f` | `TODO` | active | `assigneeId = null` |
| `59b6330d-e15b-42b2-8b18-20d942e484fe` | `IN_PROGRESS` | active | `assigneeId = null` |
| `931378b6-7d6e-48d3-b298-ae25a705025f` | `TODO` | manually archived | `assigneeId = null`, archive metadata unchanged |
| `4bb808f0-4ca6-414e-ad86-d1d063cb6ef5` | `TODO` | soft-deleted | `assigneeId = null`, delete metadata unchanged |
| `eea5a4b5-e413-4994-ac39-8a80de8c8f85` | `DONE` | active | assignee preserved |
| `21dfa3db-c2ee-4be4-a56d-6f412aeb570b` | `DONE` | manually archived | assignee preserved, archive metadata unchanged |

Database assertions from the same run:

- `Projects.owner` = new owner user id.
- New owner membership: `role = LEADER`, `isActive = true`.
- Previous owner membership: `role = MEMBER`, `isActive = false`.
- Exactly one active `LEADER` membership exists in the project.
- The previous owner immediately loses leader-only access (403 `Inactive member of this project`),
  while the new owner gains it.
- Reactivating the previous owner afterwards does **not** restore released assignments.

---

## Previous-owner confirmation email

The notification worker intentionally never notifies the previous owner (they are the actor), so the
API sends them a direct confirmation email after the transaction commits.

- Transport: existing `email.queue` via `sendEmailMessage({ to, subject, text })`
  (`src/queue/emailProducer.js`).
- Recipient: the previous owner's `Users.email` only.
- Subject: `Project Ownership Transferred`.
- Content: project name, new owner name and email, number of released unfinished assignments,
  project id, and the transfer timestamp. It states the change was made from their account and tells
  them who to contact if they did not expect it.
- Timing: after the commit and after the `project.owner_transferred` event is published. If the
  email queue is unreachable, the request surfaces an error but the transfer stays committed
  (same behaviour as the existing task email notifications).

The payload is asserted by `tests/projectOwnerTransfer.test.js` (email producer mocked); the E2E run
confirms the transfer still succeeds with the email queued. In development the email worker does not
actually send SMTP mail (the `sendMail` call is commented out); it logs and acks the message.

Recommended email body shape:

```text
Hello <previous owner name>,

Ownership of the project "<project name>" was transferred to <new owner name> (<new owner email>).

What changed:
- You are no longer the owner of this project.
- Your project membership role is now MEMBER and your membership is inactive, so you no longer have leader access.
- <releasedTaskCount> of your unfinished task assignment(s) (TODO / IN_PROGRESS) were released.
- Your completed (DONE) task assignments were preserved.

This change was made from your account. If you did not expect it, contact <new owner email> or your administrator.

Project ID: <project id>
Transferred at: <ISO-8601 timestamp>
```

---

## Verified error responses

### Self-transfer — 400 Bad Request

```json
{
  "status": "fail",
  "message": "You cannot transfer ownership to yourself"
}
```

### Inactive target member — 400 Bad Request

```json
{
  "status": "fail",
  "message": "The new owner must be an active member of this project"
}
```

### Target member not in the project — 404 Not Found

```json
{
  "status": "fail",
  "message": "Member not found in this project"
}
```

### Caller is a regular member — 403 Forbidden

```json
{
  "status": "fail",
  "message": "You are not authorized to perform this action"
}
```

### Missing `memberId` — 400 Bad Request

```json
{
  "status": "fail",
  "message": "Validation Error",
  "errors": [
    {
      "path": "body.memberId",
      "message": "Invalid input: expected string, received undefined"
    }
  ]
}
```

### Archived project — 403 Forbidden

```json
{
  "status": "fail",
  "message": "PROJECT_ARCHIVED: project is read-only"
}
```

### Soft-deleted project — 404 Not Found

```json
{
  "status": "fail",
  "message": "Project is not found"
}
```

### Concurrent transfer loses the race — 409 Conflict

Verified by firing two transfers from the same owner in parallel. Exactly one returned `200`, the
other returned:

```json
{
  "status": "fail",
  "message": "OWNER_TRANSFER_CONFLICT: project ownership changed by another request"
}
```

> Depending on timing, a loser can also be rejected earlier with `403`
> (`Only the project owner can transfer ownership`) if it revalidates after the winner commits.
> Both are correct rejections and leave no partial changes.

---

## Verification command

> Run only after the API, PostgreSQL, Redis, RabbitMQ, and **both workers** are running.

```powershell
$env:VERIFY_WORKERS="true"
node --env-file=.env.dev verify_project_owner_transfer.js
```

Without `VERIFY_WORKERS=true`, the script still verifies the endpoint, DB state, event contract,
permissions, reactivation, and concurrency, and skips the activity-log/notification assertions.
