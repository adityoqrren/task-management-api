import prisma from "../../../db/db.js";
import { CommentEditWindowExpiredError, NotFoundError } from "../../../exceptions/errors.js";
import { revokeAllCommentMentionNotifications, revokeCommentMentionNotifications } from "../../notification/repository/notificationRepository.js";
import { COMMENT_EDIT_WINDOW_MS } from "../commentEditWindow.js";

const mentionInclude = {
  orderBy: {
    startIndex: "asc",
  },
  select: {
    id: true,
    startIndex: true,
    endIndex: true,
    mentionedUser: {
      select: {
        id: true,
        username: true,
        name: true,
        profilePicture: true,
      },
    },
  },
};

const taskCommentInclude = {
  task: {
    select: {
      id: true,
      title: true,
      projectId: true,
      project: {
        select: {
          id: true,
          name: true,
          owner: true,
        },
      },
    },
  },
  user: {
    select: {
      id: true,
      name: true,
      username: true,
      email: true,
    },
  },
  mentions: mentionInclude,
};

export const getTaskComments = async ({
  taskId,
  cursor,
  limit,
}) => {
  const where = {
    taskId,
  };

  if (cursor) {
    where.OR = [
      {
        createdAt: {
          lt: new Date(cursor.createdAt),
        },
      },
      {
        createdAt: new Date(cursor.createdAt),
        id: {
          lt: cursor.id,
        },
      },
    ];
  }

  const comments = await prisma.taskComments.findMany({
    where,
    orderBy: [
      { createdAt: "desc" },
      { id: "desc" },
    ],
    take: limit + 1,
    include: {
      user: {
        select: {
          id: true,
          name: true,
          username: true,
        },
      },
      mentions: mentionInclude,
    },
  });

  const hasNext = comments.length > limit;

  if (hasNext) {
    comments.pop();
  }

  return {
    comments,
    hasNext
  };
};

export const countTaskComments = async (taskId) => {
  return prisma.taskComments.count({
    where: {
      taskId,
    },
  });
};

export const getTaskCommentById = async (commentId) => {
  return prisma.taskComments.findUnique({
    where: {
      id: commentId,
    },
    include: taskCommentInclude,
  });
};

export const getTaskCommentMentionedUserIds = async (commentId) => {
  const mentions = await prisma.taskCommentMentions.findMany({
    where: {
      taskCommentId: commentId,
    },
    select: {
      mentionedUserId: true,
    },
  });

  return [...new Set(mentions.map((mention) => mention.mentionedUserId))];
};

export const createTaskCommentWithMentions = async ({
  taskId,
  userId,
  content,
  mentions = [],
}) => {
  return prisma.$transaction(async (tx) => {
    const comment = await tx.taskComments.create({
      data: {
        taskId,
        userId,
        content,
      },
      select: {
        id: true,
      },
    });

    if (mentions.length > 0) {
      await tx.taskCommentMentions.createMany({
        data: mentions.map((mention) => ({
          taskCommentId: comment.id,
          mentionedUserId: mention.mentionedUserId,
          startIndex: mention.startIndex,
          endIndex: mention.endIndex,
        })),
      });
    }

    return tx.taskComments.findUnique({
      where: {
        id: comment.id,
      },
      include: taskCommentInclude,
    });
  });
};

/*
 * Full replacement: the caller always sends the complete new mention set.
 * Notifications of users that are no longer mentioned are revoked in the same
 * transaction, after the new set has been written.
 */
export const updateTaskCommentWithMentions = async ({
  commentId,
  content,
  mentions = [],
  removedMentionedUserIds = [],
  now = undefined,
}) => {
  return prisma.$transaction(async (tx) => {
    // Atomic deadline guard: only update the row if it is still inside the
    // edit window at write time. If no row matches, distinguish missing from
    // expired and abort the whole transaction.
    const checkTime = now ?? new Date();
    const cutoff = new Date(checkTime.getTime() - COMMENT_EDIT_WINDOW_MS);
    const updated = await tx.taskComments.updateMany({
      where: {
        id: commentId,
        createdAt: {
          gt: cutoff,
        },
      },
      data: {
        content,
      },
    });

    if (updated.count === 0) {
      const existing = await tx.taskComments.findUnique({
        where: {
          id: commentId,
        },
        select: {
          id: true,
          createdAt: true,
        },
      });

      if (!existing) {
        throw new NotFoundError("Comment not found");
      }

      throw new CommentEditWindowExpiredError();
    }

    await tx.taskCommentMentions.deleteMany({
      where: {
        taskCommentId: commentId,
      },
    });

    if (mentions.length > 0) {
      await tx.taskCommentMentions.createMany({
        data: mentions.map((mention) => ({
          taskCommentId: commentId,
          mentionedUserId: mention.mentionedUserId,
          startIndex: mention.startIndex,
          endIndex: mention.endIndex,
        })),
      });
    }

    if (removedMentionedUserIds.length > 0) {
      await revokeCommentMentionNotifications({
        commentId,
        recipientIds: removedMentionedUserIds,
        client: tx,
      });
    }

    return tx.taskComments.findUnique({
      where: {
        id: commentId,
      },
      include: taskCommentInclude,
    });
  });
};

export const deleteTaskCommentWithMentions = async (commentId) => {
  return prisma.$transaction(async (tx) => {
    await revokeAllCommentMentionNotifications({
      commentId,
      client: tx,
    });

    return tx.taskComments.delete({
      where: {
        id: commentId,
      },
      include: taskCommentInclude,
    });
  });
};
