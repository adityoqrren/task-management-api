import express from "express";

import {
  handleGetTaskComments,
  handlePostTaskComment,
  handleUpdateTaskComment,
  handleDeleteTaskComment,
} from "./controller/taskCommentController.js";

import { validateRequest } from '../../shared/middlewares/validateRequest.js';

import {
  createTaskCommentSchema,
  updateTaskCommentSchema,
} from "./taskCommentValidation.js";
import { checkProjectRoleForTask, checkTaskCommentPermission } from "../../shared/middlewares/checkProjectRole.js";


const router = express.Router();

/**
 * @swagger
 * /api/tasks/{taskId}/comments:
 *   get:
 *     summary: List task comments with mentions
 *     description: >
 *       Returns task comments ordered newest first. Every comment includes a `mentions`
 *       array resolved from `TaskCommentMentions`, so clients can render mentions from
 *       `userId` instead of matching username strings. The comment author is exposed as
 *       `user` with `id`, `name`, and `username`.
 *     tags: [Task Comments]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: taskId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: cursor
 *         schema:
 *           type: string
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 5
 *     responses:
 *       200:
 *         description: Comments retrieved successfully
 *       403:
 *         description: Caller is not an active member of the task project
 *
 *   post:
 *     summary: Create a task comment with optional mentions
 *     description: >
 *       `mentions` is optional. Each entry references the mentioned user by `userId` and
 *       the position of the literal `@username` inside `content`. Indexes are zero-based,
 *       `startIndex` is inclusive and `endIndex` is exclusive, and they must match the
 *       trimmed content that gets stored. The API validates the offsets, the mention text
 *       and that every mentioned user is an active member of the task project. Mentioning
 *       the same user more than once is allowed. In responses, `mentions[].profilePicture`
 *       is a ready-to-use presigned storage URL (or `null` when the user has no photo), never
 *       the raw object key.
 *     tags: [Task Comments]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: taskId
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
 *               - content
 *             properties:
 *               content:
 *                 type: string
 *                 maxLength: 2000
 *                 example: "@bob please check this. Also @alice, can you review the API?"
 *               mentions:
 *                 type: array
 *                 maxItems: 50
 *                 items:
 *                   type: object
 *                   required:
 *                     - userId
 *                     - startIndex
 *                     - endIndex
 *                   properties:
 *                     userId:
 *                       type: string
 *                     startIndex:
 *                       type: integer
 *                       minimum: 0
 *                     endIndex:
 *                       type: integer
 *                       minimum: 1
 *           example:
 *             content: "@bob please check this. Also @alice, can you review the API?"
 *             mentions:
 *               - userId: "2f1c7c0e-1c4e-4d4a-b8d5-9b3a5b4f2a11"
 *                 startIndex: 0
 *                 endIndex: 4
 *               - userId: "3a4b5c6d-7e8f-4a9b-8c0d-1e2f3a4b5c6d"
 *                 startIndex: 29
 *                 endIndex: 35
 *     responses:
 *       201:
 *         description: Comment created
 *         content:
 *           application/json:
 *             example:
 *               status: "success"
 *               message: "comment created"
 *               data:
 *                 id: "51a2f0e0-7b6c-4a5d-9e0f-3c2b1a0d9e8f"
 *                 taskId: "b1e4b0f0-3d2a-4c7e-8a1b-5f6d7c8e9a0b"
 *                 userId: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"
 *                 content: "@bob please check this. Also @alice, can you review the API?"
 *                 createdAt: "2026-12-08T10:00:00.000Z"
 *                 updatedAt: "2026-12-08T10:00:00.000Z"
 *                 user:
 *                   id: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"
 *                   name: "Comment Author"
 *                   username: "author"
 *                 mentions:
 *                   - id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f"
 *                     userId: "2f1c7c0e-1c4e-4d4a-b8d5-9b3a5b4f2a11"
 *                     username: "bob"
 *                     name: "Bob"
 *                     profilePicture: null
 *                     startIndex: 0
 *                     endIndex: 4
 *       400:
 *         description: >
 *           Invalid mention payload. Error messages are prefixed so clients can react:
 *           `MENTION_INVALID_PAYLOAD`, `MENTION_TOO_MANY`, `MENTION_INVALID_USER`,
 *           `MENTION_INVALID_OFFSET`, `MENTION_OUT_OF_RANGE`, `MENTION_DUPLICATE_OFFSET`,
 *           `MENTION_USER_NOT_FOUND`, `MENTION_TEXT_MISMATCH`, `MENTION_USER_NOT_ACTIVE_MEMBER`.
 *       403:
 *         description: Caller is not an active member of the task project
 */
router.get(
  "/:taskId/comments",
  checkProjectRoleForTask(["LEADER", "MEMBER"]),
  handleGetTaskComments
);

router.post(
  "/:taskId/comments",
  checkProjectRoleForTask(["LEADER", "MEMBER"]),
  validateRequest(createTaskCommentSchema),
  handlePostTaskComment
);

/**
 * @swagger
 * /api/tasks/{taskId}/comments/{commentId}:
 *   patch:
 *     summary: Edit a comment and synchronize its mentions
 *     description: >
 *       Only the comment owner can edit, and only within 10 minutes of the comment's
 *       `createdAt`. The deadline is fixed at creation time and is never reset by an edit.
 *       Requests at or after the deadline are rejected with HTTP 403 and
 *       `code: "COMMENT_EDIT_WINDOW_EXPIRED"` without changing any data. The submitted
 *       `mentions` array is the complete new mention set: existing mention rows are replaced
 *       in one transaction. Notifications of users that were removed are revoked, users that
 *       stay mentioned keep their existing notification, and users that were added become
 *       eligible for a new notification. Mention avatars are returned as presigned storage URLs.
 *     tags: [Task Comments]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: taskId
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: commentId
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
 *               - content
 *             properties:
 *               content:
 *                 type: string
 *                 maxLength: 2000
 *               mentions:
 *                 type: array
 *                 maxItems: 50
 *                 items:
 *                   type: object
 *                   required:
 *                     - userId
 *                     - startIndex
 *                     - endIndex
 *                   properties:
 *                     userId:
 *                       type: string
 *                     startIndex:
 *                       type: integer
 *                     endIndex:
 *                       type: integer
 *           example:
 *             content: "@bob and @charlie, please review this."
 *             mentions:
 *               - userId: "2f1c7c0e-1c4e-4d4a-b8d5-9b3a5b4f2a11"
 *                 startIndex: 0
 *                 endIndex: 4
 *               - userId: "4b5c6d7e-8f9a-4b0c-8d1e-2f3a4b5c6d7e"
 *                 startIndex: 9
 *                 endIndex: 17
 *     responses:
 *       200:
 *         description: Comment updated
 *       400:
 *         description: Invalid mention payload or comment content
 *       403:
 *         description: >
 *           Caller is not the comment owner/active project member, or the comment is past
 *           its edit window (`code: "COMMENT_EDIT_WINDOW_EXPIRED"`).
 *       404:
 *         description: Comment, task, or project not found
 *
 *   delete:
 *     summary: Delete a comment and revoke its mention notifications
 *     description: >
 *       Revokes every `task.comment.mentioned` notification for the comment, then deletes
 *       the comment and its mention rows. Revoked notifications stay in the database but
 *       are excluded from notification read endpoints.
 *     tags: [Task Comments]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: taskId
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: commentId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Comment deleted successfully
 *       403:
 *         description: Caller is not allowed to delete this comment
 *       404:
 *         description: Comment, task, or project not found
 */
router.patch(
  "/:taskId/comments/:commentId",
  checkTaskCommentPermission({
    allowCommentOwner: true,
  }),
  validateRequest(updateTaskCommentSchema),
  handleUpdateTaskComment
);

router.delete(
  "/:taskId/comments/:commentId",
  checkTaskCommentPermission({
    allowLeader: true,
    allowCommentOwner: true,
  }),
  handleDeleteTaskComment
);

export default router;
