import {
  countTaskComments,
  createTaskCommentWithMentions,
  deleteTaskCommentWithMentions,
  getTaskCommentById,
  getTaskCommentMentionedUserIds,
  getTaskComments,
  updateTaskCommentWithMentions,
} from "../repository/taskCommentRepository.js";

import { updateProjectLastActivityService } from "../../project/service/projectService.js";
import { getTaskById } from "../../task/repository/taskRepository.js";
import { getProjectByIdfromAll } from "../../project/repository/projectRepository.js";
import { getUserById } from "../../user/repository/userRepository.js";
import { assertTaskMutable } from "../../../shared/utils/lifecycle.js";
import { NotFoundError } from "../../../exceptions/errors.js";
import publishEvent from "../../../queue/event/eventPublisher.js";
import { generateEventId } from "../../../shared/utils/uuid.js";
import { decodeCursor, encodeCursor } from "../../../shared/utils/cursor.js";
import { validateCommentMentions } from "../taskCommentMentionValidation.js";
import { assertCommentEditWindowOpen } from "../commentEditWindow.js";
import StorageService from "../../../storage/storageService.js";

const storageService = new StorageService();

const COMMENT_PREVIEW_LENGTH = 100;

const assertTaskCommentMutable = async (taskId) => {
  if (!taskId) throw new NotFoundError('Comment not found');
  const task = await getTaskById(taskId, false);
  const project = await getProjectByIdfromAll(task?.projectId);
  assertTaskMutable(task, project);
  return task;
};

const getCommentPreview = (content) => {
  if (content.length <= COMMENT_PREVIEW_LENGTH) {
    return content;
  }

  return `${content.substring(0, COMMENT_PREVIEW_LENGTH)}...`;
};

/*
 * Mention avatars are stored as R2 object keys. The API returns a ready-to-use
 * presigned URL instead, cached per request so repeated mentions (or the same
 * user across comments) only sign once.
 */
const createProfilePictureUrlResolver = () => {
  const cache = new Map();

  return async (objectKey) => {
    if (!objectKey) return null;

    if (!cache.has(objectKey)) {
      cache.set(
        objectKey,
        storageService.createPreSignedUrl({
          bucket: process.env.R2_BUCKET_NAME,
          key: objectKey,
        }),
      );
    }

    return cache.get(objectKey);
  };
};

/*
 * The repository returns mentions with the mentioned user nested; the API
 * contract exposes a flat mention object identified by userId.
 */
const mapCommentMentions = async (
  comment,
  resolveProfilePictureUrl = createProfilePictureUrlResolver(),
) => {
  if (!comment) return comment;

  // `task` is only loaded so services can publish events and touch project
  // activity; it is not part of the comment response contract.
  const { mentions, ...rest } = comment;
  delete rest.task;

  const mappedMentions = await Promise.all(
    (mentions ?? []).map(async (mention) => ({
      id: mention.id,
      userId: mention.mentionedUser.id,
      username: mention.mentionedUser.username,
      name: mention.mentionedUser.name,
      profilePicture: await resolveProfilePictureUrl(mention.mentionedUser.profilePicture),
      startIndex: mention.startIndex,
      endIndex: mention.endIndex,
    })),
  );

  return {
    ...rest,
    mentions: mappedMentions,
  };
};

const getUniqueMentionedUserIds = (comment) => {
  return [
    ...new Set((comment.mentions ?? []).map((mention) => mention.mentionedUser.id)),
  ];
};

const publishCommentMentionedEvent = async ({
  actorId,
  actorName,
  comment,
  mentionedUserIds,
}) => {
  if (mentionedUserIds.length === 0) return;

  await publishEvent({
    id: `event-${generateEventId()}`,
    type: "task.comment.mentioned",
    actorId,
    occurredAt: new Date().toISOString(),
    payload: {
      commentId: comment.id,
      taskId: comment.task.id,
      taskTitle: comment.task.title,
      projectId: comment.task.project.id,
      projectName: comment.task.project.name,
      commentOwnerId: comment.user.id,
      actorName: actorName ?? null,
      commentPreview: getCommentPreview(comment.content),
      mentionedUserIds,
    },
  });
};

export const getTaskCommentsService = async ({
  taskId,
  cursor,
  limit,
}) => {
  const decodedCursor = cursor
    ? decodeCursor(cursor)
    : null;

  const [getTaskCommentResult, total] = await Promise.all([
    getTaskComments({ taskId, cursor: decodedCursor, limit }),
    countTaskComments(taskId),
  ]);

  const { comments, hasNext } = getTaskCommentResult;

  const nextCursor =
    comments.length > 0 && hasNext
      ? encodeCursor({
        createdAt: comments[comments.length - 1].createdAt,
        id: comments[comments.length - 1].id,
      })
      : null;

  const resolveProfilePictureUrl = createProfilePictureUrlResolver();

  return {
    comments: await Promise.all(
      comments.map((comment) => mapCommentMentions(comment, resolveProfilePictureUrl)),
    ),
    total,
    nextCursor
  };
};

export const createTaskCommentService = async ({
  userId,
  taskId,
  content,
  mentions = [],
}) => {
  const task = await assertTaskCommentMutable(taskId);

  const normalizedMentions = await validateCommentMentions({
    content,
    mentions,
    projectId: task.projectId,
  });

  const comment = await createTaskCommentWithMentions({
    taskId,
    userId,
    content,
    mentions: normalizedMentions,
  });

  const actor = await getUserById(userId);

  await publishCommentMentionedEvent({
    actorId: userId,
    actorName: actor?.name ?? null,
    comment,
    mentionedUserIds: getUniqueMentionedUserIds(comment),
  });

  //publish task.comment.created event to queue
  await publishEvent({
    id: `event-${generateEventId()}`,
    type: "task.comment.created",
    actorId: userId,
    occurredAt: new Date().toISOString(),
    payload: {
      commentId: comment.id,
      taskId: comment.task.id,
      taskTitle: comment.task.title,
      projectId: comment.task.project.id,
      projectName: comment.task.project.name,
      commentOwnerId: comment.user.id,
      assignedUserId: comment.task.assignee?.userId ?? null,
      ownerId: comment.task.project.owner,
      commentPreview: getCommentPreview(comment.content),
    },
  });

  await updateProjectLastActivityService(comment.task.projectId);

  return mapCommentMentions(comment);
};

export const updateTaskCommentService = async ({
  actorId,
  commentId,
  content,
  mentions = [],
  now = new Date(),
}) => {
  const existingComment = await getTaskCommentById(commentId);
  await assertTaskCommentMutable(existingComment?.taskId);
  assertCommentEditWindowOpen(existingComment.createdAt, now);

  const normalizedMentions = await validateCommentMentions({
    content,
    mentions,
    projectId: existingComment.task.projectId,
  });

  const nextMentionedUserIds = [
    ...new Set(normalizedMentions.map((mention) => mention.mentionedUserId)),
  ];
  const previousMentionedUserIds = await getTaskCommentMentionedUserIds(commentId);
  const removedMentionedUserIds = previousMentionedUserIds.filter(
    (userId) => !nextMentionedUserIds.includes(userId),
  );

  const comment = await updateTaskCommentWithMentions({
    commentId,
    content,
    mentions: normalizedMentions,
    removedMentionedUserIds,
  });

  const actor = await getUserById(actorId);

  await publishCommentMentionedEvent({
    actorId,
    actorName: actor?.name ?? null,
    comment,
    mentionedUserIds: getUniqueMentionedUserIds(comment),
  });

  //publish task.comment.updated event to queue
  await publishEvent({
    id: `event-${generateEventId()}`,
    type: "task.comment.updated",
    actorId,
    occurredAt: new Date().toISOString(),
    payload: {
      commentId: comment.id,
      taskId: comment.task.id,
      taskTitle: comment.task.title,
      projectId: comment.task.project.id,
      projectName: comment.task.project.name,
      commentOwnerId: comment.user.id,
      assignedUserId: comment.task.assignee?.userId ?? null,
      ownerId: comment.task.project.owner,
      commentPreview: getCommentPreview(comment.content),
    },
  });

  await updateProjectLastActivityService(comment.task.projectId);

  return mapCommentMentions(comment);
};

export const deleteTaskCommentService = async ({
  actorId,
  commentId,
}) => {
  const existingComment = await getTaskCommentById(commentId);
  await assertTaskCommentMutable(existingComment?.taskId);

  const comment = await deleteTaskCommentWithMentions(commentId);

  //publish task.comment.deleted event to queue
  await publishEvent({
    id: `event-${generateEventId()}`,
    type: "task.comment.deleted",
    actorId,
    occurredAt: new Date().toISOString(),
    payload: {
      commentId: comment.id,
      taskId: comment.task.id,
      taskTitle: comment.task.title,
      projectId: comment.task.project.id,
      projectName: comment.task.project.name,
      commentOwnerId: comment.user.id,
      assignedUserId: comment.task.assignee?.userId ?? null,
      ownerId: comment.task.project.owner,
      commentPreview: getCommentPreview(comment.content),
    },
  });

  await updateProjectLastActivityService(comment.task.projectId);

  return mapCommentMentions(comment);
};
