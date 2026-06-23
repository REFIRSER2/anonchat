-- AlterTable
ALTER TABLE "app_banners" ADD COLUMN     "click_count" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "banner_clicks" (
    "id" TEXT NOT NULL,
    "banner_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "banner_clicks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "banner_clicks_banner_id_created_at_idx" ON "banner_clicks"("banner_id", "created_at");

-- CreateIndex
CREATE INDEX "banner_clicks_user_id_banner_id_idx" ON "banner_clicks"("user_id", "banner_id");

-- AddForeignKey
ALTER TABLE "banner_clicks" ADD CONSTRAINT "banner_clicks_banner_id_fkey" FOREIGN KEY ("banner_id") REFERENCES "app_banners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "banner_clicks" ADD CONSTRAINT "banner_clicks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
