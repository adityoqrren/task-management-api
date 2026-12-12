import prisma from "../../db/db.js";
import { BadRequestError } from "../../exceptions/errors.js";

export const MAX_MENTIONS_PER_COMMENT = 50;

/*
 * Mention payloads come from the client, so every field is re-checked here.
 * Offsets are zero-based, startIndex is inclusive and endIndex is exclusive,
 * and they always refer to the exact (already trimmed) content that will be stored.
 */
const assertMentionShape = ({ mentions, content }) => {
  if (!Array.isArray(mentions)) {
    throw new BadRequestError('MENTION_INVALID_PAYLOAD: mentions must be an array');
  }

  if (mentions.length > MAX_MENTIONS_PER_COMMENT) {
    throw new BadRequestError(
      `MENTION_TOO_MANY: a comment can contain at most ${MAX_MENTIONS_PER_COMMENT} mentions`,
    );
  }

  const seenStartIndexes = new Set();

  mentions.forEach((mention, index) => {
    const { userId, startIndex, endIndex } = mention ?? {};

    if (!userId || typeof userId !== 'string') {
      throw new BadRequestError(`MENTION_INVALID_USER: mention at index ${index} has no userId`);
    }

    if (!Number.isInteger(startIndex) || !Number.isInteger(endIndex)) {
      throw new BadRequestError(
        `MENTION_INVALID_OFFSET: indexes of mention at index ${index} must be integers`,
      );
    }

    if (startIndex < 0 || endIndex <= startIndex || endIndex > content.length) {
      throw new BadRequestError(
        `MENTION_OUT_OF_RANGE: mention at index ${index} is outside the comment content`,
      );
    }

    if (seenStartIndexes.has(startIndex)) {
      throw new BadRequestError(
        `MENTION_DUPLICATE_OFFSET: more than one mention starts at index ${startIndex}`,
      );
    }

    seenStartIndexes.add(startIndex);
  });
};

export const validateCommentMentions = async ({
  content,
  mentions = [],
  projectId,
  client = prisma,
}) => {
  if (!mentions || mentions.length === 0) return [];

  if (!projectId) {
    throw new BadRequestError('MENTION_PROJECT_NOT_FOUND: comment project is unknown');
  }

  const normalizedContent = typeof content === 'string' ? content : '';
  assertMentionShape({ mentions, content: normalizedContent });

  const userIds = [...new Set(mentions.map((mention) => mention.userId))];

  const [users, activeMembers] = await Promise.all([
    client.users.findMany({
      where: { id: { in: userIds } },
      select: { id: true, username: true },
    }),
    client.projectMembers.findMany({
      where: { projectId, userId: { in: userIds }, isActive: true },
      select: { userId: true },
    }),
  ]);

  const userMap = new Map(users.map((user) => [user.id, user]));
  const activeMemberIds = new Set(activeMembers.map((member) => member.userId));

  return mentions.map((mention, index) => {
    const { userId, startIndex, endIndex } = mention;
    const user = userMap.get(userId);

    if (!user) {
      throw new BadRequestError(
        `MENTION_USER_NOT_FOUND: mentioned user of mention at index ${index} does not exist`,
      );
    }

    const mentionText = normalizedContent.slice(startIndex, endIndex);

    if (mentionText !== `@${user.username}`) {
      throw new BadRequestError(
        `MENTION_TEXT_MISMATCH: mention at index ${index} must match @${user.username}`,
      );
    }

    if (!activeMemberIds.has(userId)) {
      throw new BadRequestError(
        `MENTION_USER_NOT_ACTIVE_MEMBER: ${user.username} is not an active member of this project`,
      );
    }

    return {
      mentionedUserId: userId,
      startIndex,
      endIndex,
    };
  });
};
