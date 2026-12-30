-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "org" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "due" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "assignee" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "uid" TEXT NOT NULL,
    "org" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "seen" BOOLEAN NOT NULL DEFAULT false,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("uid","org","key")
);

-- CreateTable
CREATE TABLE "DashboardPreference" (
    "uid" TEXT NOT NULL,
    "org" TEXT NOT NULL,
    "data" JSONB NOT NULL,

    CONSTRAINT "DashboardPreference_pkey" PRIMARY KEY ("uid","org")
);

-- CreateTable
CREATE TABLE "UserPreference" (
    "uid" TEXT NOT NULL,
    "org" TEXT NOT NULL,
    "data" JSONB NOT NULL,

    CONSTRAINT "UserPreference_pkey" PRIMARY KEY ("uid","org")
);

-- CreateTable
CREATE TABLE "Activity" (
    "id" TEXT NOT NULL,
    "org" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Activity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Task_org_done_due_idx" ON "Task"("org", "done", "due");

-- CreateIndex
CREATE INDEX "Task_assignee_org_idx" ON "Task"("assignee", "org");

-- CreateIndex
CREATE INDEX "Notification_uid_org_created_idx" ON "Notification"("uid", "org", "created");

-- CreateIndex
CREATE INDEX "Activity_org_kind_created_idx" ON "Activity"("org", "kind", "created");

-- CreateIndex
CREATE INDEX "Membership_org_idx" ON "Membership"("org");

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_assignee_org_fkey" FOREIGN KEY ("assignee", "org") REFERENCES "Membership"("uid", "org") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_uid_org_fkey" FOREIGN KEY ("uid", "org") REFERENCES "Membership"("uid", "org") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DashboardPreference" ADD CONSTRAINT "DashboardPreference_uid_org_fkey" FOREIGN KEY ("uid", "org") REFERENCES "Membership"("uid", "org") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPreference" ADD CONSTRAINT "UserPreference_uid_org_fkey" FOREIGN KEY ("uid", "org") REFERENCES "Membership"("uid", "org") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

