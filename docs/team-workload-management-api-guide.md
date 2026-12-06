# Team Workload Management API Guide (Verified)

> **Verification status:** verified against the running development API on **2026-12-06**.
> Test script: `verify_team_workload.js` — **6/6 checks passed**.
>
> The request and response examples below are real captured output from that run. Temporary test
> users, projects, and tasks were removed by the script; the UUIDs below are historical examples.
>
> Captured output: `scratch/team-workload-captured.json`.

---

## Purpose

Provide project leaders and active project members with a single endpoint that feeds two
visualizations:

- **Distribution** — how qualifying tasks are spread across members (plus Unassigned).
- **Status** — how many qualifying tasks each member has in `TODO`, `IN_PROGRESS`, and `DONE`.

Both sections are computed from the same qualifying task set.

A task qualifies when it belongs to the requested project, is **not archived**, is **not
soft-deleted**, and its status is `TODO`, `IN_PROGRESS`, or `DONE`.

Membership rules:

- Active members always appear, even with zero tasks.
- Inactive members appear only when they still have qualifying `DONE` tasks.
- Unassigned tasks are always reported as a separate `unassigned` bucket, never as a member.
- Members are ordered by name A→Z.

---

## Endpoint

### `GET /api/projects/:projectId/workload`

**Permission:** active project `LEADER` or active project `MEMBER`.

**Path parameters:**

| Name | Description |
|---|---|
| `projectId` | Project ID |

**Request:**

```bash
curl "http://localhost:3000/api/projects/<project-id>/workload" \
  -H "Authorization: Bearer <access-token>"
```

**Verified response — 200 OK:**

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

In the verified run, the project contained:

- **1 active member** with 2 `TODO`, 1 `IN_PROGRESS`, and 1 `DONE` task → 4 tasks (50%).
- **1 inactive member** that kept 1 `DONE` task → 1 task (12.5%). Existing member-inactivation
  rules release non-DONE assignments, so only the historical `DONE` task remains attributed.
- **1 inactive member** without `DONE` tasks → excluded.
- **2 active members with zero tasks** (leader and a regular member) → included with 0 counts.
- **3 unassigned tasks** (1 `TODO`, 1 `IN_PROGRESS`, 1 `DONE`) → 37.5%.
- **1 manually archived task** and **1 soft-deleted task** → both excluded.

`percentage = taskCount / totalTasks * 100`, rounded to 2 decimal places. When `totalTasks` is
zero, every percentage is `0`.

---

## Active member can read the same data

The active `MEMBER` account received the same `200 OK` body as the leader. Restrictions apply only
to non-members and inactive members.

Full captured response: `scratch/team-workload-captured.json` →
`project_workload_member_view`.

---

## Project with zero qualifying tasks

A newly created project with no tasks returns `200 OK` with zero counts and zero percentages. No
division-by-zero error occurs.

**Verified response — 200 OK:**

```json
{
  "status": "success",
  "data": {
    "distribution": {
      "totalTasks": 0,
      "members": [
        {
          "memberId": "61745bff-3b69-441f-835d-81e821de0ecb",
          "name": "WL Leader 71402983",
          "taskCount": 0,
          "percentage": 0
        }
      ],
      "unassigned": {
        "taskCount": 0,
        "percentage": 0
      }
    },
    "status": {
      "members": [
        {
          "memberId": "61745bff-3b69-441f-835d-81e821de0ecb",
          "name": "WL Leader 71402983",
          "todo": 0,
          "inProgress": 0,
          "done": 0
        }
      ],
      "unassigned": {
        "todo": 0,
        "inProgress": 0,
        "done": 0
      }
    }
  }
}
```

---

## Errors

### Caller is not a project member

**Verified error — 403 Forbidden:**

```json
{
  "status": "fail",
  "message": "User is not a member of this project"
}
```

### Project is archived

An archived project is read-only, so workload is only available for active projects.

**Verified error — 403 Forbidden:**

```json
{
  "status": "fail",
  "message": "PROJECT_ARCHIVED: workload is only available for active projects"
}
```

### Project is soft-deleted

**Verified error — 404 Not Found:**

```json
{
  "status": "fail",
  "message": "Project is not found"
}
```

---

## Verification command

> Run only after the API and its dependencies (Postgres, Redis, RabbitMQ) are running.
> The script creates and removes temporary records in the `.env.dev` database.

```powershell
node --env-file=.env.dev verify_team_workload.js
```
