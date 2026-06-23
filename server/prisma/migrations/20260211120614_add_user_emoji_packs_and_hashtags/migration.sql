-- AlterTable
ALTER TABLE "emoji_packs" ADD COLUMN     "hashtags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "user_emoji_packs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "pack_id" TEXT NOT NULL,
    "added_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_emoji_packs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_emoji_packs_user_id_pack_id_key" ON "user_emoji_packs"("user_id", "pack_id");

-- CreateIndex
CREATE INDEX "emoji_packs_hashtags_idx" ON "emoji_packs" USING GIN ("hashtags");

-- AddForeignKey
ALTER TABLE "user_emoji_packs" ADD CONSTRAINT "user_emoji_packs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_emoji_packs" ADD CONSTRAINT "user_emoji_packs_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "emoji_packs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
