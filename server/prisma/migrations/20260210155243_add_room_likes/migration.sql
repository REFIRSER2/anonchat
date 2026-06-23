-- AlterTable
ALTER TABLE "rooms" ADD COLUMN     "like_count" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "room_likes" (
    "id" TEXT NOT NULL,
    "room_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "room_likes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "room_likes_room_id_idx" ON "room_likes"("room_id");

-- CreateIndex
CREATE UNIQUE INDEX "room_likes_room_id_user_id_key" ON "room_likes"("room_id", "user_id");

-- AddForeignKey
ALTER TABLE "room_likes" ADD CONSTRAINT "room_likes_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
