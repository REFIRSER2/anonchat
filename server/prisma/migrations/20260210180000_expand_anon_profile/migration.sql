-- AlterTable: Add anon profile fields to users
ALTER TABLE "users" ADD COLUMN     "anon_bio" VARCHAR(500) NOT NULL DEFAULT '',
ADD COLUMN     "anon_banner_url" TEXT,
ADD COLUMN     "anon_status_text" VARCHAR(100) NOT NULL DEFAULT '';

-- AlterTable: Add profile_type to profile_comments
ALTER TABLE "profile_comments" ADD COLUMN     "profile_type" VARCHAR(10) NOT NULL DEFAULT 'main';

-- AlterTable: Add profile_type to profile_likes
ALTER TABLE "profile_likes" ADD COLUMN     "profile_type" VARCHAR(10) NOT NULL DEFAULT 'main';

-- DropIndex: Drop old unique constraint on profile_likes
DROP INDEX "profile_likes_profile_id_user_id_key";

-- CreateIndex: Create new unique constraint including profile_type
CREATE UNIQUE INDEX "profile_likes_profile_id_user_id_profile_type_key" ON "profile_likes"("profile_id", "user_id", "profile_type");
