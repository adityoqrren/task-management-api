import { z } from "zod";

const contentSchema = z
  .string()
  .trim()
  .min(1, "Comment cannot be empty")
  .max(2000, "Comment must not exceed 2000 characters");

const mentionSchema = z.object({
  userId: z.string().min(1, "mention userId is required"),
  startIndex: z.number().int().min(0, "startIndex must be a positive integer"),
  endIndex: z.number().int().min(1, "endIndex must be a positive integer"),
});

const mentionsSchema = z
  .array(mentionSchema)
  .max(50, "A comment can contain at most 50 mentions")
  .optional();

export const createTaskCommentSchema = z.object({
  body:
    z.object({
      content: contentSchema,
      mentions: mentionsSchema,
    })
});

export const updateTaskCommentSchema = z.object({
  body:
    z.object({
      content: contentSchema,
      mentions: mentionsSchema,
    })
});
