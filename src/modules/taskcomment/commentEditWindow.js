import { CommentEditWindowExpiredError } from "../../exceptions/errors.js";

export const COMMENT_EDIT_WINDOW_MS = 10 * 60 * 1000;

const toTimestamp = (value) => {
  if (value instanceof Date) return value.getTime();
  return new Date(value).getTime();
};

export const getCommentEditDeadline = (createdAt) => {
  return new Date(toTimestamp(createdAt) + COMMENT_EDIT_WINDOW_MS);
};

export const isCommentEditWindowExpired = (createdAt, now = new Date()) => {
  return toTimestamp(now) >= toTimestamp(createdAt) + COMMENT_EDIT_WINDOW_MS;
};

export const assertCommentEditWindowOpen = (createdAt, now = new Date()) => {
  if (isCommentEditWindowExpired(createdAt, now)) {
    throw new CommentEditWindowExpiredError();
  }
};
