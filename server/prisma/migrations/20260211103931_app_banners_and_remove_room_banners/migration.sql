/*
  Warnings:

  - You are about to drop the column `banner_image_url` on the `rooms` table. All the data in the column will be lost.
  - You are about to drop the column `banner_link_url` on the `rooms` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "rooms" DROP COLUMN "banner_image_url",
DROP COLUMN "banner_link_url";

-- CreateTable
CREATE TABLE "app_banners" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(100) NOT NULL,
    "image_url" TEXT NOT NULL,
    "link_url" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),

    CONSTRAINT "app_banners_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "app_banners_is_active_order_idx" ON "app_banners"("is_active", "order");
