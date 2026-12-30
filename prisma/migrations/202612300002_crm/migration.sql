-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "contact" TEXT;

-- CreateTable
CREATE TABLE "Contact" (
    "org" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "photo" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "owner" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "merged" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modified" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PipelineStage" (
    "org" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "PipelineStage_pkey" PRIMARY KEY ("org","id")
);

-- CreateTable
CREATE TABLE "CrmConfig" (
    "org" TEXT NOT NULL,
    "weights" JSONB NOT NULL,
    "cursor" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CrmConfig_pkey" PRIMARY KEY ("org")
);

-- CreateTable
CREATE TABLE "Lead" (
    "org" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "factors" JSONB NOT NULL,
    "status" TEXT NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("org","contact")
);

-- CreateTable
CREATE TABLE "Deal" (
    "org" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "probability" INTEGER NOT NULL,
    "closing" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "modified" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Deal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollowUp" (
    "org" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "time" TEXT NOT NULL,
    "reminder" INTEGER NOT NULL,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "FollowUp_pkey" PRIMARY KEY ("org","task")
);

-- CreateTable
CREATE TABLE "SavedFilter" (
    "org" TEXT NOT NULL,
    "uid" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "data" JSONB NOT NULL,

    CONSTRAINT "SavedFilter_pkey" PRIMARY KEY ("org","uid","name")
);

-- CreateTable
CREATE TABLE "ImportHistory" (
    "org" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "accepted" INTEGER NOT NULL,
    "rejected" INTEGER NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Company" (
    "org" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("org","name")
);

-- CreateTable
CREATE TABLE "LeadSource" (
    "org" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "LeadSource_pkey" PRIMARY KEY ("org","name")
);

-- CreateTable
CREATE TABLE "Tag" (
    "org" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("org","name")
);

-- CreateTable
CREATE TABLE "CustomField" (
    "org" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "CustomField_pkey" PRIMARY KEY ("org","name")
);

-- CreateTable
CREATE TABLE "Note" (
    "org" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "body" TEXT NOT NULL,

    CONSTRAINT "Note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmEvent" (
    "org" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "body" TEXT NOT NULL,

    CONSTRAINT "CrmEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssignmentHistory" (
    "org" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "previous" TEXT,
    "assigned" TEXT,

    CONSTRAINT "AssignmentHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadScore" (
    "org" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "score" INTEGER NOT NULL,
    "breakdown" JSONB NOT NULL,

    CONSTRAINT "LeadScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Contact_org_email_idx" ON "Contact"("org", "email");

-- CreateIndex
CREATE INDEX "Contact_org_phone_idx" ON "Contact"("org", "phone");

-- CreateIndex
CREATE INDEX "Contact_org_owner_archived_idx" ON "Contact"("org", "owner", "archived");

-- CreateIndex
CREATE INDEX "Contact_org_modified_idx" ON "Contact"("org", "modified");

-- CreateIndex
CREATE UNIQUE INDEX "Contact_org_id_key" ON "Contact"("org", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PipelineStage_org_name_key" ON "PipelineStage"("org", "name");

-- CreateIndex
CREATE INDEX "Lead_org_stage_score_idx" ON "Lead"("org", "stage", "score");

-- CreateIndex
CREATE INDEX "Deal_org_contact_idx" ON "Deal"("org", "contact");

-- CreateIndex
CREATE INDEX "Deal_org_stage_closing_idx" ON "Deal"("org", "stage", "closing");

-- CreateIndex
CREATE UNIQUE INDEX "FollowUp_task_key" ON "FollowUp"("task");

-- CreateIndex
CREATE INDEX "FollowUp_org_contact_idx" ON "FollowUp"("org", "contact");

-- CreateIndex
CREATE INDEX "ImportHistory_org_created_idx" ON "ImportHistory"("org", "created");

-- CreateIndex
CREATE INDEX "Note_org_contact_created_idx" ON "Note"("org", "contact", "created");

-- CreateIndex
CREATE INDEX "CrmEvent_org_contact_created_idx" ON "CrmEvent"("org", "contact", "created");

-- CreateIndex
CREATE INDEX "AssignmentHistory_org_contact_created_idx" ON "AssignmentHistory"("org", "contact", "created");

-- CreateIndex
CREATE INDEX "LeadScore_org_contact_created_idx" ON "LeadScore"("org", "contact", "created");

-- CreateIndex
CREATE INDEX "Task_org_contact_idx" ON "Task"("org", "contact");

-- CreateIndex
CREATE UNIQUE INDEX "Task_org_id_key" ON "Task"("org", "id");

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_org_contact_fkey" FOREIGN KEY ("org", "contact") REFERENCES "Contact"("org", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_owner_org_fkey" FOREIGN KEY ("owner", "org") REFERENCES "Membership"("uid", "org") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PipelineStage" ADD CONSTRAINT "PipelineStage_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmConfig" ADD CONSTRAINT "CrmConfig_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_org_contact_fkey" FOREIGN KEY ("org", "contact") REFERENCES "Contact"("org", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_org_stage_fkey" FOREIGN KEY ("org", "stage") REFERENCES "PipelineStage"("org", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_org_contact_fkey" FOREIGN KEY ("org", "contact") REFERENCES "Contact"("org", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_org_stage_fkey" FOREIGN KEY ("org", "stage") REFERENCES "PipelineStage"("org", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_owner_org_fkey" FOREIGN KEY ("owner", "org") REFERENCES "Membership"("uid", "org") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_org_contact_fkey" FOREIGN KEY ("org", "contact") REFERENCES "Contact"("org", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_org_task_fkey" FOREIGN KEY ("org", "task") REFERENCES "Task"("org", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedFilter" ADD CONSTRAINT "SavedFilter_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportHistory" ADD CONSTRAINT "ImportHistory_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Company" ADD CONSTRAINT "Company_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadSource" ADD CONSTRAINT "LeadSource_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tag" ADD CONSTRAINT "Tag_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomField" ADD CONSTRAINT "CustomField_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_org_contact_fkey" FOREIGN KEY ("org", "contact") REFERENCES "Contact"("org", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmEvent" ADD CONSTRAINT "CrmEvent_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmEvent" ADD CONSTRAINT "CrmEvent_org_contact_fkey" FOREIGN KEY ("org", "contact") REFERENCES "Contact"("org", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentHistory" ADD CONSTRAINT "AssignmentHistory_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentHistory" ADD CONSTRAINT "AssignmentHistory_org_contact_fkey" FOREIGN KEY ("org", "contact") REFERENCES "Contact"("org", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadScore" ADD CONSTRAINT "LeadScore_org_fkey" FOREIGN KEY ("org") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadScore" ADD CONSTRAINT "LeadScore_org_contact_fkey" FOREIGN KEY ("org", "contact") REFERENCES "Contact"("org", "id") ON DELETE CASCADE ON UPDATE CASCADE;


CREATE FUNCTION relay_crm_init(workspace text) RETURNS void LANGUAGE sql AS $$
 INSERT INTO "CrmConfig"(org,weights) VALUES(workspace,'[25,20,15,15,15,10]'::jsonb);
 INSERT INTO "PipelineStage"(org,id,name,position)
 SELECT workspace,id,name,pos FROM (VALUES ('new','New lead',0),('contacted','Contacted',1),('qualified','Qualified',2),('proposal','Proposal sent',3),('negotiation','Negotiation',4),('won','Won',5),('lost','Lost',6)) stages(id,name,pos);
$$;
SELECT relay_crm_init(id) FROM "Organisation";
CREATE FUNCTION relay_crm_new_org() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM relay_crm_init(NEW.id); RETURN NEW; END; $$;
CREATE TRIGGER relay_crm_defaults AFTER INSERT ON "Organisation" FOR EACH ROW EXECUTE FUNCTION relay_crm_new_org();
CREATE INDEX crm_name ON "Contact"(org,lower(data->>'name'));
CREATE INDEX crm_source ON "Contact"(org,(data->>'source'));
CREATE INDEX crm_tags ON "Contact" USING gin ((data->'tags'));
CREATE VIEW "CrmRows" AS
SELECT c.org,c.id,c.owner,c.data,c.version,c.archived,c.created,c.modified,c.phone,c.email,
 l.stage,l.score,l.status,l.factors,s.name AS "stageName",
 coalesce(d.amount,0)::float8 AS amount,coalesce(d.won,0)::float8 AS won,coalesce(d.opened,0)::float8 AS opened,
 coalesce(d.wins,0)::integer AS wins,coalesce(d.losses,0)::integer AS losses,
 coalesce(d.qualified,false) OR l.stage IN ('qualified','proposal','negotiation','won') AS qualified,
 f.next AS "nextDate"
 FROM "Contact" c JOIN "Lead" l ON l.org=c.org AND l.contact=c.id
 JOIN "PipelineStage" s ON s.org=c.org AND s.id=l.stage
 LEFT JOIN LATERAL (SELECT sum(amount) amount,sum(amount) FILTER(WHERE stage='won') won,
 sum(amount) FILTER(WHERE stage NOT IN ('won','lost')) opened,
 count(*) FILTER(WHERE stage='won') wins,count(*) FILTER(WHERE stage='lost') losses,
 bool_or(stage IN ('qualified','proposal','negotiation','won')) qualified
 FROM "Deal" WHERE org=c.org AND contact=c.id) d ON true
 LEFT JOIN LATERAL (SELECT min(t.due) AS next FROM "FollowUp" a JOIN "Task" t ON t.org=a.org AND t.id=a.task
 WHERE a.org=c.org AND a.contact=c.id AND NOT a.cancelled AND NOT t.done) f ON true
 WHERE c.merged IS NULL;
