-- CreateTable
CREATE TABLE "app_notices" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "content" TEXT NOT NULL,
    "type" VARCHAR(30) NOT NULL DEFAULT 'announcement',
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "author_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_notices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "app_notices_is_active_is_pinned_priority_idx" ON "app_notices"("is_active", "is_pinned", "priority");

-- CreateIndex
CREATE INDEX "app_notices_type_is_active_idx" ON "app_notices"("type", "is_active");

-- AddForeignKey
ALTER TABLE "app_notices" ADD CONSTRAINT "app_notices_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
