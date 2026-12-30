CREATE TABLE "Workflow" (
 id text PRIMARY KEY, org text NOT NULL REFERENCES "Organisation"(id) ON DELETE CASCADE,
 actor text NOT NULL, name text NOT NULL, state text NOT NULL, kind text NOT NULL,
 graph jsonb NOT NULL, version integer NOT NULL DEFAULT 0, digest text,
 modified timestamptz NOT NULL DEFAULT now(), started timestamptz NOT NULL DEFAULT now(),
 UNIQUE(org,id)
);
CREATE INDEX "Workflow_org_state_kind_idx" ON "Workflow"(org,state,kind);
CREATE TABLE "FlowRun" (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, org text NOT NULL, flow text NOT NULL,
 event text NOT NULL, graph jsonb NOT NULL, actor text NOT NULL, payload jsonb NOT NULL,
 step text NOT NULL DEFAULT 'start', state text NOT NULL DEFAULT 'Queued', logs jsonb NOT NULL DEFAULT '[]',
 due timestamptz NOT NULL DEFAULT now(), created timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(org,flow) REFERENCES "Workflow"(org,id) ON DELETE CASCADE, UNIQUE(flow,event)
);
CREATE INDEX "FlowRun_state_due_idx" ON "FlowRun"(state,due);
CREATE INDEX "FlowRun_org_created_idx" ON "FlowRun"(org,created);
CREATE FUNCTION relay_enqueue() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE k text; e text; p jsonb;
BEGIN
 IF current_setting('relay.processing',true)='on' THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='Lead' THEN
   IF TG_OP='INSERT' THEN k:='New lead';
   ELSIF OLD.stage IS DISTINCT FROM NEW.stage THEN k:='Stage changed';
   ELSIF OLD.score IS DISTINCT FROM NEW.score THEN k:='Score changed';
   ELSE RETURN NEW; END IF;
   e:=gen_random_uuid()::text;
   p:=jsonb_build_object('contact',NEW.contact,'stage',NEW.stage,'score',NEW.score);
 ELSE
   IF NEW.inbound=0 OR (TG_OP='UPDATE' AND NEW.inbound<=OLD.inbound) THEN RETURN NEW; END IF;
   k:='Incoming message'; e:=NEW.id||':'||NEW.inbound;
   p:=jsonb_build_object('contact',NEW.contact,'message',(SELECT m->>'body' FROM jsonb_array_elements(NEW.messages) WITH ORDINALITY a(m,i) WHERE m->>'role'='Visitor' ORDER BY i DESC LIMIT 1));
 END IF;
 INSERT INTO "FlowRun"(org,flow,event,graph,actor,payload)
 SELECT org,id,e,graph,actor,p FROM "Workflow" WHERE org=NEW.org AND state='Active' AND kind=k ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER relay_lead AFTER INSERT OR UPDATE OF stage,score ON "Lead" FOR EACH ROW EXECUTE FUNCTION relay_enqueue();
CREATE TRIGGER relay_inbound AFTER INSERT OR UPDATE OF inbound ON "BotThread" FOR EACH ROW EXECUTE FUNCTION relay_enqueue();
