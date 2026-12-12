-- CreateTable
CREATE TABLE "TaskCommentMentions" (
    "id" TEXT NOT NULL,
    "task_comment_id" TEXT NOT NULL,
    "mentioned_user_id" TEXT NOT NULL,
    "start_index" INTEGER NOT NULL,
    "end_index" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskCommentMentions_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Notifications" ADD COLUMN     "comment_id" TEXT,
ADD COLUMN     "revoked_at" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "TaskCommentMentions_task_comment_id_start_index_key" ON "TaskCommentMentions"("task_comment_id", "start_index");

-- CreateIndex
CREATE INDEX "TaskCommentMentions_mentioned_user_id_idx" ON "TaskCommentMentions"("mentioned_user_id");

-- CreateIndex
CREATE INDEX "Notifications_comment_id_idx" ON "Notifications"("comment_id");

-- AddForeignKey
ALTER TABLE "TaskCommentMentions" ADD CONSTRAINT "TaskCommentMentions_task_comment_id_fkey" FOREIGN KEY ("task_comment_id") REFERENCES "TaskComments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskCommentMentions" ADD CONSTRAINT "TaskCommentMentions_mentioned_user_id_fkey" FOREIGN KEY ("mentioned_user_id") REFERENCES "Users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
