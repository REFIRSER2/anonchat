-- AlterTable
ALTER TABLE "profile_comments" ADD COLUMN     "author_nickname" VARCHAR(20) NOT NULL DEFAULT '',
ADD COLUMN     "author_profile_type" VARCHAR(10) NOT NULL DEFAULT 'main';

-- AlterTable
ALTER TABLE "room_members" ADD COLUMN     "profile_type" VARCHAR(10) NOT NULL DEFAULT 'anonymous';

-- AlterTable
ALTER TABLE "rooms" ADD COLUMN     "chat_bg_color" VARCHAR(7),
ADD COLUMN     "chat_date_divider_color" VARCHAR(7),
ADD COLUMN     "chat_msg_box_color" VARCHAR(7),
ADD COLUMN     "chat_nickname_color" VARCHAR(7),
ADD COLUMN     "chat_system_msg_color" VARCHAR(7),
ADD COLUMN     "chat_text_color" VARCHAR(7),
ADD COLUMN     "chat_theme" VARCHAR(20),
ADD COLUMN     "chat_timestamp_color" VARCHAR(7),
ADD COLUMN     "member_approval" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "slow_mode_seconds" INTEGER;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "anon_avatar_url" TEXT,
ADD COLUMN     "anon_nickname" VARCHAR(20) NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "profile_likes" (
    "id" TEXT NOT NULL,
    "profile_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "profile_likes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "profile_likes_profile_id_idx" ON "profile_likes"("profile_id");

-- CreateIndex
CREATE UNIQUE INDEX "profile_likes_profile_id_user_id_key" ON "profile_likes"("profile_id", "user_id");

-- AddForeignKey
ALTER TABLE "profile_likes" ADD CONSTRAINT "profile_likes_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_likes" ADD CONSTRAINT "profile_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
