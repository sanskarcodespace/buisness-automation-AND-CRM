-- AlterTable
ALTER TABLE "BotThread" ADD COLUMN     "assignee" TEXT,
ADD COLUMN     "inbound" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "labels" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "notes" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "priority" TEXT NOT NULL DEFAULT 'Normal',
ADD COLUMN     "seen" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'Open';

-- CreateTable
CREATE TABLE "SavedReply" (
    "id" TEXT NOT NULL,
    "org" TEXT NOT NULL,
    "uid" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,

    CONSTRAINT "SavedReply_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboxFile" (
    "id" TEXT NOT NULL,
    "org" TEXT NOT NULL,
    "thread" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "content" TEXT NOT NULL,

    CONSTRAINT "InboxFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SavedReply_org_uid_title_key" ON "SavedReply"("org", "uid", "title");

-- CreateIndex
CREATE INDEX "InboxFile_org_thread_idx" ON "InboxFile"("org", "thread");

-- CreateIndex
CREATE INDEX "BotThread_org_modified_idx" ON "BotThread"("org", "modified");

-- CreateIndex
CREATE INDEX "BotThread_org_assignee_status_idx" ON "BotThread"("org", "assignee", "status");

-- CreateIndex
CREATE UNIQUE INDEX "BotThread_org_id_key" ON "BotThread"("org", "id");

-- AddForeignKey
ALTER TABLE "SavedReply" ADD CONSTRAINT "SavedReply_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboxFile" ADD CONSTRAINT "InboxFile_org_thread_fkey" FOREIGN KEY ("org", "thread") REFERENCES "BotThread"("org", "id") ON DELETE CASCADE ON UPDATE CASCADE;


UPDATE "BotThread" t SET inbound = (SELECT count(*)::integer FROM jsonb_array_elements(t.messages) AS m WHERE m->>'role'='Visitor');
