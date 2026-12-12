import express from 'express';
import { authenticate } from '../../shared/middlewares/authMiddlewares.js';
import { handleAddProjectMember, handlePostProject, handleDeleteProject, handleGetProjectById, handleGetProjectMembers, handleGetMemberTaskSummary, handleGetProjectWorkload, handleGetProjects, handleUpdateProject, handleUpdateActiveProjectMember, handleArchiveProject, handleUnarchiveProject, handleSoftDeleteProject, handleGetProjectByIdFromAll, handleGetProjectTasks, handleRestoreSoftDeletedProject, handleGetProjectStatistics, handleGetRecentProjectTasks, handleTransferProjectOwner } from './controller/projectController.js';
import { checkProjectRole } from '../../shared/middlewares/checkProjectRole.js';
import { validateRequest } from '../../shared/middlewares/validateRequest.js';
import { postMemberSchema, postProjectSchema, updateMemberActiveStatusSchema, transferProjectOwnerSchema } from './projectValidation.js';
import { projectsLimiter } from '../../shared/middlewares/rateLimiter.js';
;

const router = express.Router();

router.use(authenticate);
router.use(projectsLimiter);

/**
 * @swagger
 * /api/projects:
 *   post:
 *     summary: Create a new project
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *             properties:
 *               name:
 *                 type: string
 *                 example: "My New Project"
 *     responses:
 *       201:
 *         description: Project created successfully
 *         content:
 *           application/json:
 *             example:
 *               status: "success"
 *               message: "project has been created"
 *               data:
 *                 projectId: "uuid-project-id"
 *                 name: "My New Project"
 *       401:
 *         description: Unauthorized
 *   get:
 *     summary: Get all projects for current user
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: List of projects retrieved successfully
 *         content:
 *           application/json:
 *             example:
 *               status: "success"
 *               data:
 *                 - id: "uuid-project-1"
 *                   name: "Project A"
 *                   owner: "owner-id"
 *                   role: "LEADER"
 *               pagination:
 *                 total: 1
 *                 page: 1
 *                 totalPages: 1
 *                 limit: 10
 *                 hasPrev: false
 *                 hasNext: false
 */
router.post('/', validateRequest(postProjectSchema), handlePostProject);
router.get('/', handleGetProjects);
// router.get('/all', handleGetProjectsFromAll);
router.get('/all/:id', checkProjectRole(['LEADER'], true), handleGetProjectByIdFromAll);
/**
 * @swagger
 * /api/projects/{id}:
 *   get:
 *     summary: Get project by ID
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Project details retrieved successfully
 *         content:
 *           application/json:
 *             example:
 *               status: "success"
 *               data:
 *                 id: "uuid"
 *                 name: "My Project"
 *                 members: []
 */
/**
 * @swagger
 * /api/projects/{projectId}/workload:
 *   get:
 *     summary: Get project team workload
 *     description: >
 *       Returns member task distribution and per-status task counts for the project.
 *       Only non-archived, non-deleted tasks are counted. Archived and soft-deleted
 *       projects are not available. Accessible to active project leaders and members.
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: projectId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Workload retrieved successfully
 *         content:
 *           application/json:
 *             example:
 *               status: "success"
 *               data:
 *                 distribution:
 *                   totalTasks: 3
 *                   members:
 *                     - memberId: "uuid-member"
 *                       name: "Alice"
 *                       taskCount: 2
 *                       percentage: 66.67
 *                   unassigned:
 *                     taskCount: 1
 *                     percentage: 33.33
 *                 status:
 *                   members:
 *                     - memberId: "uuid-member"
 *                       name: "Alice"
 *                       todo: 1
 *                       inProgress: 0
 *                       done: 1
 *                   unassigned:
 *                     todo: 1
 *                     inProgress: 0
 *                     done: 0
 *       403:
 *         description: Caller is not an active member of the project, or the project is archived
 *       404:
 *         description: Project not found or soft-deleted
 */
router.get('/:projectId/workload', checkProjectRole(['LEADER', 'MEMBER']), handleGetProjectWorkload);
router.get('/:id/statistics', checkProjectRole(['LEADER', 'MEMBER']), handleGetProjectStatistics);
router.get('/:id', checkProjectRole(['LEADER', 'MEMBER']), handleGetProjectById);

/**
 * @swagger
 * /api/projects/{id}:
 *   patch:
 *     summary: Update project details
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *     responses:
 *       200:
 *         description: Project updated successfully
 *         content:
 *           application/json:
 *             example:
 *               status: "success"
 *               message: "project has been edited"
 *               data:
 *                 projectId: "uuid-project-id"
 *                 name: "Updated Project Name"
 *   delete:
 *     summary: Delete project permanently
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *     responses:
 *       200:
 *         description: Project deleted successfully
 *         content:
 *           application/json:
 *             example:
 *               status: "success"
 *               message: "project is success deleted"
 */
router.patch('/:id', validateRequest(postProjectSchema), handleUpdateProject);

/**
 * @swagger
 * /api/projects/{id}/archive:
 *   patch:
 *     summary: Archive a project and its non-archived tasks
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Project archived successfully
 *       403:
 *         description: Only the project leader can archive the project
 */
router.patch('/:id/archive', checkProjectRole(['LEADER']), handleArchiveProject);

/**
 * @swagger
 * /api/projects/{id}/unarchive:
 *   patch:
 *     summary: Unarchive a project and restore tasks archived by the project
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Project unarchived successfully
 *       403:
 *         description: Only the project leader can unarchive the project
 */
router.patch('/:id/unarchive', checkProjectRole(['LEADER']), handleUnarchiveProject);

router.patch('/:id/soft-delete', checkProjectRole(['LEADER']), handleSoftDeleteProject);
router.patch('/:id/restore', checkProjectRole(['LEADER'], true), handleRestoreSoftDeletedProject);
router.delete('/:id', checkProjectRole(['LEADER'], true), handleDeleteProject);

/**
 * @swagger
 * /api/projects/{id}/owner:
 *   patch:
 *     summary: Transfer project ownership to another active member
 *     description: >
 *       Only the current project owner can transfer ownership. The selected member must be an
 *       active member of the same project (`memberId` is a ProjectMembers.id, not a Users.id).
 *       On success the new owner becomes LEADER, the previous owner becomes an inactive MEMBER,
 *       and the previous owner's TODO / IN_PROGRESS task assignments are released. DONE assignments
 *       and all archive/delete metadata are preserved.
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - memberId
 *             properties:
 *               memberId:
 *                 type: string
 *                 example: "uuid-project-member-id"
 *     responses:
 *       200:
 *         description: Ownership transferred successfully
 *         content:
 *           application/json:
 *             example:
 *               status: "success"
 *               message: "project ownership has been transferred"
 *               data:
 *                 projectId: "uuid-project"
 *                 previousOwnerId: "uuid-previous-owner-user"
 *                 previousOwnerMemberId: "uuid-previous-owner-member"
 *                 newOwnerId: "uuid-new-owner-user"
 *                 newOwnerMemberId: "uuid-new-owner-member"
 *                 releasedTaskCount: 2
 *       400:
 *         description: Invalid body, self-transfer, or inactive target member
 *       403:
 *         description: Caller is not the project owner, or the project is archived
 *       404:
 *         description: Project or member not found
 *       409:
 *         description: Concurrent ownership transfer conflict
 */
router.patch('/:id/owner', validateRequest(transferProjectOwnerSchema), checkProjectRole(['LEADER']), handleTransferProjectOwner);

/**
 * @swagger
 * /api/projects/{id}/tasks:
 *   get:
 *     summary: Get all tasks in a project
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: List of tasks retrieved successfully
 *         content:
 *           application/json:
 *             example:
 *               status: "success"
 *               data:
 *                 - id: "uuid-task-1"
 *                   title: "Task in Project"
 *                   completed: false
 *               pagination:
 *                 total: 1
 *                 page: 1
 *                 totalPages: 1
 *                 limit: 10
 *                 hasPrev: false
 *                 hasNext: false
 */
router.get('/:id/tasks/recent', checkProjectRole(['LEADER', 'MEMBER']), handleGetRecentProjectTasks);
router.get('/:id/tasks/', checkProjectRole(['LEADER', 'MEMBER']), handleGetProjectTasks);

/**
 * @swagger
 * /api/projects/members:
 *   post:
 *     summary: Add member to project
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - projectId
 *               - userId
 *             properties:
 *               projectId:
 *                 type: string
 *               userId:
 *                 type: string
 *     responses:
 *       201:
 *         description: Member added successfully
 *         content:
 *           application/json:
 *             example:
 *               status: "success"
 *               message: "member has been added"
 *               data:
 *                 id: "uuid-member"
 *                 userId: "uuid-user"
 *                 projectId: "uuid-project"
 */
router.post('/members', validateRequest(postMemberSchema), checkProjectRole(['LEADER']), handleAddProjectMember);

/**
 * @swagger
 * /api/projects/{id}/members:
 *   get:
 *     summary: Get project members
 *     description: >
 *       Returns every member of the project. Optional query parameters support the mention
 *       autocomplete: `search` matches username or display name (case-insensitive) and
 *       `activeOnly=true` keeps only active members.
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *       - in: query
 *         name: search
 *         required: false
 *         schema:
 *           type: string
 *         description: Case-insensitive match on username or name
 *       - in: query
 *         name: activeOnly
 *         required: false
 *         schema:
 *           type: boolean
 *         description: When true, only active members are returned
 *     responses:
 *       200:
 *         description: List of members retrieved successfully
 *         content:
 *           application/json:
 *             example:
 *               status: "success"
 *               data:
 *                 - memberId: "uuid-member-1"
 *                   userId: "uuid-user-1"
 *                   name: "Bob"
 *                   username: "bob"
 *                   profilePicture: null
 *                   role: "MEMBER"
 *                   isActive: true
 *                   joinedAt: "2026-12-08T10:00:00.000Z"
 *                   photoProfile: null
 */
router.get('/:id/members/', checkProjectRole(['LEADER', 'MEMBER']), handleGetProjectMembers);

/**
 * @swagger
 * /api/projects/{projectId}/members/{memberId}/task-summary:
 *   get:
 *     summary: Get task counts for a project member
 *     description: >
 *       Returns the member's unfinished and completed task counts in the project.
 *       Unfinished tasks are TODO and IN_PROGRESS; completed tasks are DONE.
 *       Deleted tasks are excluded. Active and archived tasks are both included.
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: projectId
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: memberId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Member task summary retrieved successfully
 *         content:
 *           application/json:
 *             example:
 *               status: "success"
 *               data:
 *                 memberId: "uuid-member"
 *                 projectId: "uuid-project"
 *                 unfinishedTasks:
 *                   total: 5
 *                   todo: 3
 *                   inProgress: 2
 *                 completedTasks:
 *                   total: 7
 *       403:
 *         description: Only the project leader can view this summary
 *       404:
 *         description: Project or member not found
 */
router.get('/:projectId/members/:memberId/task-summary', checkProjectRole(['LEADER']), handleGetMemberTaskSummary);

/**
 * @swagger
 * /api/projects/{projectId}/members/{memberId}/active:
 *   patch:
 *     summary: Activate or deactivate a project member
 *     description: >
 *       Only the project owner can change a member's active status.
 *       The owner cannot change their own status; ownership must be transferred
 *       to another member first. Deactivating a member also unassigns them from
 *       TODO and IN_PROGRESS tasks in the project.
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: projectId
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: memberId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - isActive
 *             properties:
 *               isActive:
 *                 type: boolean
 *                 example: false
 *     responses:
 *       200:
 *         description: Member status updated successfully
 *         content:
 *           application/json:
 *             example:
 *               status: "success"
 *               message: "member has been inactivated"
 *               data:
 *                 memberId: "uuid-member"
 *                 projectId: "uuid-project"
 *                 userId: "uuid-user"
 *                 role: "MEMBER"
 *                 isActive: false
 *                 releasedTaskCount: 2
 *       400:
 *         description: Invalid request body, or the project is archived/read-only
 *       403:
 *         description: Caller is not the project owner, or is trying to change their own active status
 *       404:
 *         description: Project or member not found
 */
router.patch('/:projectId/members/:memberId/active', validateRequest(updateMemberActiveStatusSchema), checkProjectRole(['LEADER']), handleUpdateActiveProjectMember);

export default router;