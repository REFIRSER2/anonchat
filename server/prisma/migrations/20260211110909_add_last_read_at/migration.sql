-- AlterTable
ALTER TABLE "room_members" ADD COLUMN     "last_read_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "country" VARCHAR(2);
