-- DropForeignKey
ALTER TABLE "threads" DROP CONSTRAINT "threads_parent_message_id_fkey";

-- AlterTable
ALTER TABLE "rooms" ADD COLUMN     "announcement_content" TEXT;

-- AlterTable
ALTER TABLE "thread_members" ADD COLUMN     "can_join" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "can_send" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "can_view" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "threads" ALTER COLUMN "parent_message_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "message_reactions" (
    "id" TEXT NOT NULL,
    "message_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "emoji" VARCHAR(32) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_reactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "message_reactions_message_id_idx" ON "message_reactions"("message_id");

-- CreateIndex
CREATE UNIQUE INDEX "message_reactions_message_id_user_id_emoji_key" ON "message_reactions"("message_id", "user_id", "emoji");

-- AddForeignKey
ALTER TABLE "message_reactions" ADD CONSTRAINT "message_reactions_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "threads" ADD CONSTRAINT "threads_parent_message_id_fkey" FOREIGN KEY ("parent_message_id") REFERENCES "messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
