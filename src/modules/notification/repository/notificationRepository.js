import prisma from "../../../db/db.js";

export const getNotificationsByRecipient = async ({
  recipientId,
  limit,
  cursor
}) => {
  return prisma.notifications.findMany({
    where: {
      recipientId,
      revokedAt: null,
      ...(cursor && {
        createdAt: {
          lt: new Date(cursor)
        }
      })
    },
    orderBy: {
      createdAt: 'desc'
    },
    select: {
      id: true,
      type: true,
      actorId: true,
      title: true,
      message: true,
      entityType: true,
      entityId: true,
      projectId: true,
      commentId: true,
      isRead: true,
      revokedAt: true,
      createdAt: true,
    },
    take: limit
  });
};

export const countUnreadNotifications = async (recipientId) => {
  return prisma.notifications.count({
    where: {
      recipientId,
      isRead: false,
      revokedAt: null
    }
  });
};

export const markNotificationAsRead = async ({
  notificationId,
  recipientId
}) => {
  return prisma.notifications.updateMany({
    where: {
      id: notificationId,
      recipientId,
      revokedAt: null
    },
    data: {
      isRead: true,
    }
  });
};

export const markAllNotificationsAsRead = async (recipientId) => {
  return prisma.notifications.updateMany({
    where: {
      recipientId,
      isRead: false,
      revokedAt: null
    },
    data: {
      isRead: true,
    }
  });
};

/*
 * Mention notifications are revoked, never deleted: the row stays as an audit
 * trail while every read endpoint hides it.
 */
export const revokeCommentMentionNotifications = async ({
  commentId,
  recipientIds = null,
  client = prisma,
}) => {
  const where = {
    type: 'task.comment.mentioned',
    revokedAt: null,
    commentId,
  };

  if (recipientIds !== null) {
    where.recipientId = { in: recipientIds };
  }

  return client.notifications.updateMany({
    where,
    data: {
      revokedAt: new Date(),
    },
  });
};

export const revokeAllCommentMentionNotifications = async ({
  commentId,
  client = prisma,
}) => {
  return revokeCommentMentionNotifications({ commentId, client });
};
