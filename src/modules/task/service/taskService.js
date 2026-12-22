// import { ta } from "zod/locales";
// import { redis } from "../../config/redis.js";
import { BadRequestError, InternalServerError, NotFoundError } from "../../../exceptions/errors.js";
import { getProjectMemberByMemberIdService, updateProjectLastActivityService } from "../../project/service/projectService.js";
import { getProjectMemberByMemberId, getProjectByIdfromAll } from "../../project/repository/projectRepository.js";
import { makeError } from "../../../shared/utils/response.js";
import { assertProjectMutable, assertTaskArchivable, assertTaskMutable, assertTaskReopenAllowed, assertTaskRestorable, assertTaskUnarchivable } from "../../../shared/utils/lifecycle.js";
import { bulkMarkTasksCompleted, bulkSoftDeleteTasks, addTask, deleteTask, findValidTasksByIds, getAllTasks, getTaskById, softDeleteTask, editTask, archiveTask, unarchiveTask, softDeleteTasksByProjectId, restoreSoftDeletedTasksByProjectId, addTaskAttachment, getTaskAttachmentById, getTaskAttachmentsByTaskId, getTaskAttachmentFilenamesByTaskId, deleteTaskAttachment, getTasksByIds, getTaskStatisticsByProjectId, getUserTaskCounts } from "../repository/taskRepository.js";
import path from 'path';
import StorageService from "../../../storage/storageService.js";
import CacheService from "../../../cache/cacheService.js";
import { sendEmailMessage } from "../../../queue/emailProducer.js";
import publishEvent from "../../../queue/event/eventPublisher.js";
import { generateEventId } from "../../../shared/utils/uuid.js";
import { sanitizeDescription } from "../../../shared/utils/sanitizeHtml.js";

const storageService = new StorageService();
const redisClient = new CacheService();

const invalidateUserTaskCaches = async (userIds = []) => {
  for (const userId of new Set(userIds.filter(Boolean))) {
    const cacheGroupKey = `tasks_cache_group:user:${userId}`;
    const keys = await redisClient.getCacheGroup(cacheGroupKey);
    if (keys.length) {
      await redisClient.delete(keys);
      await redisClient.delete(cacheGroupKey);
    }
  }
};

const invalidateProjectTaskCache = async (projectId) => {
  const cacheGroupKey = `project_cache_group:project:${projectId}:tasks`;
  const keys = await redisClient.getCacheGroup(cacheGroupKey);
  if (keys.length) {
    await redisClient.delete(keys);
    await redisClient.delete(cacheGroupKey);
  }
};

const getProjectLifecycleState = async (projectId) => {
  if (!projectId) return null;
  return getProjectByIdfromAll(projectId);
};

const MAX_FILE_NAME_ATTEMPTS = 10;

const generateUniqueFileName = (baseName) => {
  const ext = path.extname(baseName);
  const nameWithoutExt = ext ? baseName.slice(0, -ext.length) : baseName;
  const randomId = Array.from({ length: 12 }, () =>
    'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(Math.random() * 36))
  ).join('');
  return `${nameWithoutExt} (${randomId})${ext}`;
};

export const addTaskService = async (userId, data) => {
  if (!data.projectId) throw new BadRequestError('projectId is required');
  const project = await getProjectLifecycleState(data.projectId);
  assertProjectMutable(project);

  if (data.description !== undefined) {
    data.description = sanitizeDescription(data.description);
  }
  if (data.status) {
    if (data.status === 'DONE') {
      data.completed = true;
    } else {
      data.completed = false;
    }
  }
  if (data.priority) {
    data.priority = data.priority.toUpperCase();
  } else {
    data.priority = 'MEDIUM';
  }
  const addedTask = await addTask(data);

  //TODO: invalidate project task
  const cacheGroupKey = `project_cache_group:project:${addedTask.projectId}:tasks`;
  const keys = await redisClient.getCacheGroup(cacheGroupKey);
  if (keys.length) {
    await redisClient.delete(keys); // hapus semua cache project list
    await redisClient.delete(cacheGroupKey); // bersihkan set-nya juga
  }

  //publish task.created event to queue
  await publishEvent({
    id: 'event-' + generateEventId(),
    type: 'task.created',
    actorId: userId,
    occurredAt: new Date().toISOString(),
    payload: {
      taskId: addedTask.id,
      taskTitle: addedTask.title,
      projectId: addedTask.projectId,
      projectName: addedTask.project?.name ?? null,
    },
  });

  await updateProjectLastActivityService(addedTask.projectId);
  return addedTask;
};

//TODO: if getAllTasksByProjectIdService and getAllTasksByUserIdService have many similar code, refactor it
export const getAllTasksService = async (status, queryParams) => {
  const { tasks, totalTasks } = await getAllTasks(status, queryParams);

  return { tasks, totalTasks };
};

export const getAllTasksByProjectIdService = async ({ isSimpleQuery, status, queryParams }) => {
  const { page, limit } = queryParams;
  const projectId = queryParams.filter.projectId;
  const cacheKey = `tasks:project:${projectId}:tasks:page:${page}:limit:${limit}`;
  const cacheGroupKey = `project_cache_group:project:${projectId}:tasks`;
  if (isSimpleQuery) {
    const cached = await redisClient.get(cacheKey);
    console.log(`isSimpleQuery: ${isSimpleQuery}`);

    if (cached) {
      console.log('🟢 Cache hit:', cacheKey);
      const { tasks, totalTasks } = JSON.parse(cached);
      return { isFromCache: true, tasks, totalTasks };
    }
  }

  const { tasks, totalTasks } = await getAllTasks(status, queryParams);

  if (isSimpleQuery) {
    console.log('🔴 Cache miss:', cacheKey);
    //send to user task cache
    await redisClient.set(cacheKey, JSON.stringify({ tasks, totalTasks }), 60); // Cache for 60 seconds
    //save to cache group
    await redisClient.saveToCacheGroup(cacheGroupKey, cacheKey);
  }

  return { isFromCache: false, tasks, totalTasks };
}

export const getAllTasksByUserIdService = async ({ isSimpleQuery, status, queryParams }) => {
  const { userId, page, limit } = queryParams;
  const cacheKey = `tasks:user:${userId}:page:${page}:limit:${limit}`;
  const cacheGroupKey = `tasks_cache_group:user:${userId}`;
  if (isSimpleQuery) {
    const cached = await redisClient.get(cacheKey);
    console.log(`isSimpleQuery: ${isSimpleQuery}`);

    if (cached) {
      console.log('🟢 Cache hit:', cacheKey);
      const { tasks, totalTasks } = JSON.parse(cached);
      return { isFromCache: true, tasks, totalTasks };
    }
  }

  const { tasks, totalTasks } = await getAllTasks(status, {
    ...queryParams,
    excludeArchivedProjects: true,
  });

  if (isSimpleQuery) {
    console.log('🔴 Cache miss:', cacheKey);
    //send to user task cache
    await redisClient.set(cacheKey, JSON.stringify({ tasks, totalTasks }), 60); // Cache for 60 seconds
    //save to cache group
    await redisClient.saveToCacheGroup(cacheGroupKey, cacheKey);
  }

  return { isFromCache: false, tasks, totalTasks };

}

export const getTaskByIdService = async ({ taskId, withDeleted, includeAttachments = false }) => {
  const task = await getTaskById(taskId, withDeleted, includeAttachments);
  if (!task) throw new NotFoundError('Task not found');

  if (includeAttachments && task.taskAttachments) {
    const storageService = new StorageService();
    const taskAttachmentsWithUrl = await Promise.all(task.taskAttachments.map(async (attachment) => {
      const { bucketKey, objectKey, ...attachmentDetail } = attachment;
      const fileUrl = await storageService.createPreSignedUrl({
        bucket: bucketKey,
        key: objectKey,
      });
      return {
        ...attachmentDetail,
        fileUrl,
      };
    }));

    const { taskAttachments, ...taskDetail } = task;
    return {
      ...taskDetail,
      taskAttachments: taskAttachmentsWithUrl,
    };
  }

  const { taskAttachments, ...taskDetail } = task;
  return taskDetail;
};

export const getTasksByIdsService = async ({ taskIds, withDeleted }) => {
  return await getTasksByIds(taskIds, withDeleted);
}

export const getTaskByIdWithDeletedDataService = async (userId, id) => {
  const task = await getTaskById(id, true);
  if (!task || task.userId !== userId) throw makeError('Task not found', 400);
  return task;
};

/**
 * assigneeUserId : user id of member assigned to this task (if this task has been assigned)
 * memberId : member id of a user will be assigned to this task
 * @returns 
 */
export const assignActiveTaskService = async ({ taskId, projectId, ownerEmail, assigneeUserId, assigneeEmail, memberId, actorId }) => {
  if (!taskId) throw new NotFoundError('Task not found');
  const taskExisting = await getTaskById(taskId, false);
  const taskProject = await getProjectLifecycleState(taskExisting?.projectId ?? projectId);
  assertTaskMutable(taskExisting, taskProject);

  let newAssigneeUsername;
  let newAssigneeEmail;

  const affectedUsers = new Set();
  if (assigneeUserId != null) {
    affectedUsers.add(assigneeUserId);
  }

  // only if it is not assigned to null
  if (memberId != null) {
    // check if memberId is id of member in task's project
    const newAssigneeMember = await getProjectMemberByMemberIdService({ projectId, memberId });
    if (!newAssigneeMember.isActive) {
      throw new BadRequestError('ASSIGNEE_INACTIVE: cannot assign a task to an inactive project member');
    }
    const { userId: newAssigneeUserId, user: { username: _newAssigneeUsername, email: _newAssigneeEmail } } = newAssigneeMember;

    // if new member is the same as assigned member
    if (assigneeUserId === newAssigneeUserId) {
      return {
        id: taskId,
        assigneeId: memberId,
      }
    }
    if (newAssigneeUserId != null) {
      affectedUsers.add(newAssigneeUserId);
    }
    newAssigneeUsername = _newAssigneeUsername;
    newAssigneeEmail = _newAssigneeEmail;
  }

  const editedTask = await editTask(taskId, {
    assigneeId: memberId
  });

  const { title, description } = editedTask;

  console.log(`${newAssigneeEmail} - ${newAssigneeUsername} - ${assigneeEmail} - ${ownerEmail} `);

  //TODO: email to old assigned user if this task is unassigned from him
  if (assigneeEmail != null) {
    await sendEmailMessage({
      to: assigneeEmail,
      subject: "Task Unassigned",
      text: `
        Task (id : ${taskId}) is unassigned from you.
        title : ${title}
        description : ${description}
      `
    });
  }

  if (memberId != null) {
    //TODO: email to newAssigneeUser if this task assigned to him
    await sendEmailMessage({
      to: newAssigneeEmail,
      subject: "Task Assigned",
      text: `
        Task (id : ${taskId}) is assigned to you.
        title : ${title}
        description : ${description}
      `
    });

    // email to owner if this task is assigned to new user
    await sendEmailMessage({
      to: ownerEmail,
      subject: "Task Assigned",
      text: `
        Task (id : ${taskId}) is assigned to ${newAssigneeUsername}.
        title : ${title}
        description : ${description}
      `
    });

    //publish task.assigned event to queue
    await publishEvent({
      id: 'event-' + generateEventId(),
      type: 'task.assigned',
      actorId: editedTask.project.owner,
      occurredAt: new Date().toISOString(),
      payload: {
        taskId: editedTask.id,
        taskTitle: editedTask.title,
        projectId: editedTask.projectId,
        projectName: editedTask.project.name,
        assignedUserId: editedTask.assignee.userId,
      }
    });
  } else {
    // email to owner if this task is assigned to null
    await sendEmailMessage({
      to: ownerEmail,
      subject: "Task Deassigned",
      text: `
        Task (id : ${taskId}) is de-assigned from ${newAssigneeUsername}.
        title : ${title}
        description : ${description}
      `
    });

    //publish task.unassigned event to queue when a previous assignee existed
    if (assigneeUserId != null) {
      await publishEvent({
        id: 'event-' + generateEventId(),
        type: 'task.unassigned',
        actorId: actorId ?? editedTask.project.owner,
        occurredAt: new Date().toISOString(),
        payload: {
          taskId: editedTask.id,
          taskTitle: editedTask.title,
          projectId: editedTask.projectId,
          projectName: editedTask.project.name,
          assignedUserId: assigneeUserId,
          ownerId: editedTask.project.owner,
        }
      });
    }
  }

  //invalidate user cache for both (assignee or new assignee)
  for (const userId of affectedUsers) {
    const cacheGroupKey = `tasks_cache_group:user:${userId}`;
    const keys = await redisClient.getCacheGroup(cacheGroupKey);
    if (keys.length) {
      await redisClient.delete(keys); // hapus semua cache task list user
      await redisClient.delete(cacheGroupKey); // bersihkan set-nya juga
    }
  }

  //TODO: invalidate project task
  const cacheGroupKey = `project_cache_group:project:${projectId}:tasks`;
  const keys = await redisClient.getCacheGroup(cacheGroupKey);
  if (keys.length) {
    await redisClient.delete(keys); // hapus semua cache project list
    await redisClient.delete(cacheGroupKey); // bersihkan set-nya juga
  }

  await updateProjectLastActivityService(projectId);
  return editedTask;

}

export const editTaskService = async ({ userId, taskId, ownerEmail, assigneeUserId, data, statusUpdate = false }) => {
  console.log(`ini user id : ${userId}`)

  if (!taskId) throw new NotFoundError('Task not found');
  const taskExisting = await getTaskById(taskId, false);
  const taskProject = await getProjectLifecycleState(taskExisting?.projectId);
  assertTaskMutable(taskExisting, taskProject);

  if (data.description !== undefined) {
    data.description = sanitizeDescription(data.description);
  }

  if (data.priority) {
    data.priority = data.priority.toUpperCase();
  }

  if (data.status) {
    if (data.status === 'DONE') {
      data.completed = true;
    } else {
      data.completed = false;
    }
  } else if (data.completed !== undefined) {
    if (data.completed) {
      data.status = 'DONE';
    } else {
      data.status = 'TODO';
    }
  }

  assertTaskReopenAllowed(taskExisting, data.status);

  const editedTask = await editTask(taskId, data);

  console.log(`ini member id assignee : ${editedTask.assigneeId}`);

  //invalidate user cache
  if (assigneeUserId) {
    const cacheGroupKey = `tasks_cache_group:user:${assigneeUserId}`;
    const keys = await redisClient.getCacheGroup(cacheGroupKey);
    if (keys.length) {
      await redisClient.delete(keys); // hapus semua cache task list user
      await redisClient.delete(cacheGroupKey); // bersihkan set-nya juga
    }
  }

  const { projectId, title, description, assigneeId: picId, completed, status, priority, startDate, dueDate } = editedTask;
  const assigneeEmail = editedTask.assignee?.user?.email ?? null;

  // send email to assignee (if has been assigned)
  // Never notify the actor about their own action.
  if (assigneeEmail && editedTask.assignee?.userId !== userId) {
    await sendEmailMessage({
      to: assigneeEmail,
      subject: "Task Updated",
      text: `
        Task assigned to you (id : ${taskId}) has been updated.
        title : ${title}
        description : ${description}
      `
    });
  }

  const isNewlyCompleted = (statusUpdate && editedTask.completed) || (data.status === 'DONE' && editedTask.completed);
  if (isNewlyCompleted) {
    //publish task.completed event to queue
    await publishEvent({
      id: 'event-' + generateEventId(),
      type: 'task.completed',
      actorId: userId,
      occurredAt: new Date().toISOString(),
      payload: {
        taskId: editedTask.id,
        taskTitle: editedTask.title,
        projectId: editedTask.projectId,
        projectName: editedTask.project.name,
        assignedUserId: editedTask.assignee?.userId ?? null,
        ownerId: editedTask.project.owner,
      },
    });
  } else {
    //publish task.updated event to queue
    await publishEvent({
      id: 'event-' + generateEventId(),
      type: 'task.updated',
      actorId: userId, // owner or assignee can update
      occurredAt: new Date().toISOString(),
      payload: {
        taskId: editedTask.id,
        taskTitle: editedTask.title,
        projectId: editedTask.projectId,
        projectName: editedTask.project.name,
        assignedUserId: editedTask.assignee?.userId ?? null,
        ownerId: editedTask.project.owner,
      },
    });

    // send email to owner, unless the owner is the actor
    if (editedTask.project.owner !== userId) {
      await sendEmailMessage({
        to: ownerEmail,
        subject: "Task Updated",
        text: `
          Task owned by you (id : ${taskId}) has been updated.
          title : ${title}
          description : ${description}
        `
      });
    }
  }

  //TODO: invalidate project task
  const cacheGroupKey = `project_cache_group:project:${projectId}:tasks`;
  const keys = await redisClient.getCacheGroup(cacheGroupKey);
  if (keys.length) {
    await redisClient.delete(keys); // hapus semua cache project list
    await redisClient.delete(cacheGroupKey); // bersihkan set-nya juga
  }

  await updateProjectLastActivityService(projectId);
  return {
    taskId,
    projectId,
    title,
    description,
    picId,
    completed,
    status,
    priority,
    startDate,
    dueDate,
  };
};

export const archiveTaskService = async ({ userId, taskId }) => {
  if (!taskId) throw new NotFoundError('Task not found');
  const task = await getTaskById(taskId, true);
  const project = await getProjectLifecycleState(task?.projectId);
  assertTaskArchivable(task, project);

  const archivedTask = await archiveTask(taskId);

  await invalidateUserTaskCaches([task.assignee?.userId, archivedTask.assignee?.userId]);
  await invalidateProjectTaskCache(archivedTask.projectId);

  //publish task.archived event to queue
  await publishEvent({
    id: 'event-' + generateEventId(),
    type: 'task.archived',
    actorId: userId,
    occurredAt: new Date().toISOString(),
    payload: {
      taskId: archivedTask.id,
      taskTitle: archivedTask.title,
      projectId: archivedTask.projectId,
      projectName: archivedTask.project?.name ?? null,
      assignedUserId: archivedTask.assignee?.userId ?? null,
      ownerId: archivedTask.project?.owner ?? null,
      archiveSource: 'MANUAL',
    },
  });

  await updateProjectLastActivityService(archivedTask.projectId);

  return {
    taskId: archivedTask.id,
    archivedAt: archivedTask.archivedAt,
    archiveSource: archivedTask.archiveSource,
  };
};

export const unarchiveTaskService = async ({ userId, taskId, confirmAssigneeRemoval = false }) => {
  if (!taskId) throw new NotFoundError('Task not found');
  const task = await getTaskById(taskId, true);
  const project = await getProjectLifecycleState(task?.projectId);
  assertTaskUnarchivable(task, project);

  const data = {};
  let assigneeUserId = task.assignee?.userId ?? null;

  // DONE tasks keep their assignee as a historical record.
  // Only non-DONE legacy assignments require an explicit confirmation to be released.
  if (task.assigneeId && task.status !== 'DONE') {
    const member = await getProjectMemberByMemberId(task.projectId, task.assigneeId);
    const isActiveMember = Boolean(member?.isActive);
    if (!isActiveMember) {
      if (!confirmAssigneeRemoval) {
        throw new BadRequestError('ASSIGNEE_INACTIVE_CONFIRMATION_REQUIRED');
      }
      data.assigneeId = null;
    }
  }

  const updatedTask = await unarchiveTask(taskId, data);

  await invalidateUserTaskCaches([assigneeUserId, updatedTask.assignee?.userId]);
  await invalidateProjectTaskCache(updatedTask.projectId);

  //publish task.unarchived event to queue
  await publishEvent({
    id: 'event-' + generateEventId(),
    type: 'task.unarchived',
    actorId: userId,
    occurredAt: new Date().toISOString(),
    payload: {
      taskId: updatedTask.id,
      taskTitle: updatedTask.title,
      projectId: updatedTask.projectId,
      projectName: updatedTask.project?.name ?? null,
      assignedUserId: updatedTask.assignee?.userId ?? null,
      ownerId: updatedTask.project?.owner ?? null,
      archiveSource: 'MANUAL',
    },
  });

  await updateProjectLastActivityService(updatedTask.projectId);

  return {
    taskId: updatedTask.id,
    archivedAt: updatedTask.archivedAt,
    archiveSource: updatedTask.archiveSource,
    assigneeId: updatedTask.assigneeId,
  };
};

export const softDeleteTaskService = async ({ taskId, assigneeUserId, projectId, actorId }) => {
  if (!taskId) throw new NotFoundError('Task not found');
  const task = await getTaskById(taskId, true);
  if (!task) throw new NotFoundError('Task not found');
  const project = await getProjectLifecycleState(task.projectId ?? projectId);
  assertProjectMutable(project);
  if (task.deletedAt) throw new BadRequestError('Task is already deleted');

  const softDeletedTask = await softDeleteTask(taskId);

  await invalidateUserTaskCaches([assigneeUserId, task.assignee?.userId]);
  await invalidateProjectTaskCache(softDeletedTask.projectId);

  //publish task.deleted event to queue
  await publishEvent({
    id: 'event-' + generateEventId(),
    type: 'task.deleted',
    actorId,
    occurredAt: new Date().toISOString(),
    payload: {
      taskId: softDeletedTask.id,
      taskTitle: softDeletedTask.title,
      projectId: softDeletedTask.projectId,
      projectName: softDeletedTask.project?.name ?? null,
      assignedUserId: task.assignee?.userId ?? null,
      ownerId: project?.owner ?? null,
    },
  });

  await updateProjectLastActivityService(softDeletedTask.projectId);
  return softDeletedTask;
};

export const softDeleteTasksByProjectService = async (projectId) => {
  try {
    const result = await softDeleteTasksByProjectId(projectId);
    //TODO : invalidate cache related to assignee of each task
    //TODO : invalidate project task
    return result;
  } catch (error) {
    console.error(`Failed to soft delete tasks of project ${projectId}:`, error);
    throw new InternalServerError("Failed to soft delete tasks of this project");
  }
};

export const restoreSoftDeletedTaskService = async (taskId) => {
  if (!taskId) throw new NotFoundError('Task not found');
  const existing = await getTaskById(taskId, true)
  if (!existing) throw new NotFoundError('Task not found');
  if (existing.deletedAt == null) throw new BadRequestError('Task not yet deleted');

  const project = await getProjectLifecycleState(existing.projectId);
  assertTaskRestorable(project);

  let projectMember = null;
  const data = {
    deletedAt: null,
    deleteSource: null,
  }

  //if task has been assigned
  if (existing.assigneeId) {
    projectMember = await getProjectMemberByMemberId(existing.projectId, existing.assigneeId);
    // if projectMember is null (member has exited) or member is inactive and the task is not DONE
    if (!projectMember || (!projectMember.isActive && existing.status !== 'DONE')) {
      data.assigneeId = null;
    }
  }

  const updatedTask = await editTask(taskId, data);

  //publish event task.restored
  await publishEvent({
    id: 'event-' + generateEventId(),
    type: 'task.restored',
    actorId: updatedTask.project.owner,
    occurredAt: new Date().toISOString(),
    payload: {
      taskId: updatedTask.id,
      taskTitle: updatedTask.title,
      projectId: updatedTask.projectId,
      projectName: updatedTask.project.name,
      assignedUserId: updatedTask.assignee?.userId ?? null,
      ownerId: updatedTask.project.owner,
    },
  });

  await invalidateUserTaskCaches([existing.assignee?.userId, updatedTask.assignee?.userId]);
  await invalidateProjectTaskCache(updatedTask.projectId);
  await updateProjectLastActivityService(updatedTask.projectId);

  return updatedTask;
};

export const restoreSoftDeletedTasksByProjectIdService = async (projectId) => {
  try {
    return await restoreSoftDeletedTasksByProjectId(projectId);
  } catch (error) {
    console.error(`Failed to restore tasks of project ${projectId}:`, error);
    throw new InternalServerError("Failed to restore tasks of this project");
  }
}

export const deleteTaskService = async ({ userId, taskId }) => {
  const existing = await getTaskById(taskId, true);
  if (!existing) throw new NotFoundError('Task not found');
  if (existing.deletedAt == null) throw new BadRequestError('Task not yet deleted');

  const project = await getProjectLifecycleState(existing.projectId);
  assertProjectMutable(project);

  const deletedTask = await deleteTask(taskId);
  // Invalidate cache: delete cache
  // const deleteOnRedis = await redis.del(
  //   `tasks:${deletedTask.userId}`,
  // );
  // const deleteOnRedis2 = await redis.del(`tasks:${deletedTask.userId}:${deletedTask.projectId}`);
  // console.log(`deleted data on redis : ${deleteOnRedis} - ${deleteOnRedis2}`);
  //publish task.permanent.deleted event to queue
  await publishEvent({
    id: 'event-' + generateEventId(),
    type: 'task.permanent.deleted',
    actorId: userId,
    occurredAt: new Date().toISOString(),
    payload: {
      taskId: deletedTask.id,
      taskTitle: deletedTask.title,
      projectId: deletedTask.projectId,
      projectName: existing.project.name,
    },
  });
  await updateProjectLastActivityService(deletedTask.projectId);
  return deletedTask;
};

// Task Attachment
export const addTaskAttachmentService = async ({ taskId, userId, fileName, originalFileName, fileBuffer, objectKey, fileMimeType, size }) => {
  if (!taskId) throw new NotFoundError('Task not found');
  const task = await getTaskById(taskId, false);
  const project = await getProjectLifecycleState(task?.projectId);
  assertTaskMutable(task, project);

  // upload to bucket
  const presignedUrlFromBucket = await storageService.writeFile(fileBuffer, objectKey, fileMimeType);

  // determine a unique display file name within this task, resilient to concurrent uploads
  let attachment;
  for (let attempt = 0; attempt < MAX_FILE_NAME_ATTEMPTS; attempt++) {
    const existingFileNames = await getTaskAttachmentFilenamesByTaskId(taskId);
    const displayFileName = existingFileNames.includes(fileName)
      ? generateUniqueFileName(fileName)
      : fileName;

    try {
      attachment = await addTaskAttachment({
        taskId,
        userId,
        fileName: displayFileName,
        originalFileName,
        bucketKey: process.env.R2_BUCKET_NAME,
        objectKey,
        mimeType: fileMimeType,
        size,
      });
      break;
    } catch (error) {
      // P2002 = unique constraint violation on [taskId, fileName] (race with a concurrent upload)
      if (error?.code === 'P2002') {
        continue;
      }
      throw error;
    }
  }

  if (!attachment) {
    throw new InternalServerError('Failed to generate a unique file name for the attachment');
  }

  await publishEvent({
    id: `event-${generateEventId()}`,
    type: "task.attachment.added",
    actorId: userId,
    occurredAt: new Date().toISOString(),
    payload: {
      attachmentId: attachment.id,
      taskId: attachment.task.id,
      taskTitle: attachment.task.title,
      projectId: attachment.task.projectId,
      projectName: attachment.task.project.name,
      fileName: attachment.fileName,
      originalFileName: attachment.originalFileName,
      attachmentOwnerId: attachment.userId,
      assignedUserId: attachment.task.assigneeId ?? null,
      ownerId: attachment.task.project.owner,
    },
  });

  await updateProjectLastActivityService(attachment.task.projectId);
  return {
    id: attachment.id,
    taskId,
    userId,
    projectId: attachment.task.projectId,
    taskTitle: attachment.task.title,
    fileName: attachment.fileName,
    originalFileName: attachment.originalFileName,
    mimeType: attachment.mimeType,
    size: attachment.size,
    fileUrl: presignedUrlFromBucket,
    createdAt: attachment.createdAt,
    updatedAt: attachment.updatedAt,
  };
};

export const addTaskImageService = addTaskAttachmentService;

export const getTaskAttachmentsService = async ({ taskId, type = 'all' }) => {
  const task = await getTaskById(taskId, false);
  if (!task) throw new NotFoundError('Task not found');

  const attachments = await getTaskAttachmentsByTaskId(taskId, type);
  const attachmentsWithUrl = await Promise.all(attachments.map(async (attachment) => {
    const { bucketKey, objectKey, ...detail } = attachment;
    const fileUrl = await storageService.createPreSignedUrl({
      bucket: bucketKey,
      key: objectKey,
    });
    return {
      ...detail,
      fileUrl,
    };
  }));

  return attachmentsWithUrl;
};

export const deleteTaskAttachmentService = async ({ userId, taskId, attachmentId }) => {
  if (!taskId) throw new NotFoundError('Task not found');
  const task = await getTaskById(taskId, false);
  const project = await getProjectLifecycleState(task?.projectId);
  assertTaskMutable(task, project);

  const existing = await getTaskAttachmentById(taskId, attachmentId);
  if (!existing) throw new NotFoundError('Attachment not found');
  const deletedAttachment = await deleteTaskAttachment(attachmentId);

  // deleting from bucket
  // TODO: in the next step after outbox pattern implemented, we must use transaction for this stuff too
  try {
    const deleteFromBucket = await storageService.deleteFile(
      existing.objectKey
    );

    if (!deleteFromBucket.success) {
      console.error(
        `Failed to delete attachment object from storage: ${existing.objectKey}`
      );
    }
  } catch (error) {
    console.error(
      `Failed to delete attachment object from storage: ${error.message}`
    );
  }

  //TODO: implement Outbox Pattern soon. publishing event no need in this function after that.
  await publishEvent({
    id: `event-${generateEventId()}`,
    type: "task.attachment.deleted",
    actorId: userId,
    occurredAt: new Date().toISOString(),
    payload: {
      attachmentId: deletedAttachment.id,
      taskId: deletedAttachment.task.id,
      taskTitle: deletedAttachment.task.title,
      projectId: deletedAttachment.task.projectId,
      projectName: deletedAttachment.task.project.name,
      fileName: deletedAttachment.fileName,
      originalFileName: deletedAttachment.originalFileName,
      attachmentOwnerId: deletedAttachment.userId,
      assignedUserId: deletedAttachment.task.assigneeId ?? null,
      ownerId: deletedAttachment.task.project.owner,
    },
  });
  await updateProjectLastActivityService(existing.task.projectId);
  return deletedAttachment;
};

export const deleteTaskImageService = async ({ taskId, imageId }) => {
  return await deleteTaskAttachmentService({ taskId, attachmentId: imageId });
};


/*-------------Bulk Operations----------------*/

export const bulkSoftDeleteTasksService = async (userId, taskIds) => {
  const result = await bulkSoftDeleteTasks(userId, taskIds);

  if (result.count === 0) {
    throw makeError('No tasks were soft deleted', 400);
  }

  return result;
};

// export const bulkMarkTasksCompletedService = async (userId, taskIds) => {
//   const result = await bulkMarkTasksCompleted(userId, taskIds);

//   if (result.count === 0) {
//     throw makeError('No tasks were marked as completed', 400);
//   }

//   return result;
// };

// Mark tasks completed but we check the valid ids before
// Perform bulk update: mark tasks as completed
export const bulkMarkCompletedService = async (taskIds, userId) => {
  // Step 1: Retrieve valid task IDs
  const validTasks = await findValidTasksByIds(taskIds, userId, { completed: false });
  const validIds = validTasks.map(task => task.id);

  if (validIds.length === 0) {
    throw makeError('No valid tasks found to update. Maybe status has been completed', 400);
  }

  // Step 2: Perform bulk update
  await bulkMarkTasksCompleted(userId, validIds);

  const projectIds = [...new Set(validTasks.map(t => t.projectId))];
  for (const pId of projectIds) {
    await updateProjectLastActivityService(pId);
  }

  // Step 3: Identify failed task IDs (not found or invalid)
  const failedIds = taskIds.filter(id => !validIds.includes(id));

  return {
    successIds: validIds,
    failedIds,
  };
};

export const getTaskStatisticsByProjectIdService = async (projectId, options = {}) => {
  return await getTaskStatisticsByProjectId(projectId, options);
};

export const getUserTaskCountsService = async (userId) => {
  return await getUserTaskCounts(userId);
};




