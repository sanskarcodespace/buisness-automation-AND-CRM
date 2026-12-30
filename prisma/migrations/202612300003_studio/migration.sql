-- CreateTable
CREATE TABLE "Chatbot" (
    "id" TEXT NOT NULL,
    "org" TEXT NOT NULL,
    "draft" JSONB NOT NULL,
    "published" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "modified" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Chatbot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeSource" (
    "id" TEXT NOT NULL,
    "org" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "error" TEXT NOT NULL,
    "modified" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Passage" (
    "org" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "part" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "terms" TEXT[],

    CONSTRAINT "Passage_pkey" PRIMARY KEY ("org","source","part")
);

-- CreateTable
CREATE TABLE "BotThread" (
    "id" TEXT NOT NULL,
    "org" TEXT NOT NULL,
    "bot" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "messages" JSONB NOT NULL,
    "node" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "contact" TEXT,
    "modified" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BotThread_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Chatbot_org_modified_idx" ON "Chatbot"("org", "modified");

-- CreateIndex
CREATE UNIQUE INDEX "Chatbot_org_id_key" ON "Chatbot"("org", "id");

-- CreateIndex
CREATE INDEX "KnowledgeSource_org_modified_idx" ON "KnowledgeSource"("org", "modified");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeSource_org_id_key" ON "KnowledgeSource"("org", "id");

-- CreateIndex
CREATE INDEX "Passage_terms_idx" ON "Passage" USING GIN ("terms");

-- CreateIndex
CREATE INDEX "BotThread_org_bot_modified_idx" ON "BotThread"("org", "bot", "modified");

-- AddForeignKey
ALTER TABLE "Chatbot" ADD CONSTRAINT "Chatbot_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeSource" ADD CONSTRAINT "KnowledgeSource_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Passage" ADD CONSTRAINT "Passage_org_source_fkey" FOREIGN KEY ("org", "source") REFERENCES "KnowledgeSource"("org", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BotThread" ADD CONSTRAINT "BotThread_org_bot_fkey" FOREIGN KEY ("org", "bot") REFERENCES "Chatbot"("org", "id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "BotThread_bot_secret_key" ON "BotThread"("bot","secret");
