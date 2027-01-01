CREATE TABLE "PlanQuota" (tier text PRIMARY KEY, caps jsonb NOT NULL);
CREATE TABLE "Subscription" (
 org text PRIMARY KEY REFERENCES "Organisation"(id) ON DELETE CASCADE,
 tier text NOT NULL DEFAULT 'Enterprise', status text NOT NULL DEFAULT 'Trial',
 cycle text NOT NULL DEFAULT 'Monthly', due timestamptz DEFAULT (now()+interval '14 days'),
 method text NOT NULL DEFAULT 'None', details jsonb NOT NULL DEFAULT '{}', tax integer NOT NULL DEFAULT 0 CHECK (tax BETWEEN 0 AND 10000),
 version integer NOT NULL DEFAULT 0, usage jsonb NOT NULL DEFAULT '{}',
 bucket text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC','YYYY-MM')
);
CREATE INDEX "Subscription_due_idx" ON "Subscription"(due);
CREATE TABLE "BillingEvent" (
 org text NOT NULL REFERENCES "Subscription"(org) ON DELETE CASCADE,
 id text NOT NULL, kind text NOT NULL, tier text NOT NULL, cycle text NOT NULL, state text NOT NULL,
 total integer NOT NULL, tax integer NOT NULL, details jsonb NOT NULL, method text NOT NULL,
 created timestamptz NOT NULL DEFAULT now(), reference text, PRIMARY KEY(org,id)
);
CREATE INDEX "BillingEvent_org_created_idx" ON "BillingEvent"(org,created);
CREATE UNIQUE INDEX "BillingEvent_refund" ON "BillingEvent"(org,reference) WHERE state='Refunded';
ALTER TABLE "FlowRun" ADD COLUMN metered boolean NOT NULL DEFAULT false;
UPDATE "FlowRun" SET metered=true WHERE state<>'Queued' OR logs<>'[]'::jsonb;
CREATE FUNCTION relay_new_subscription() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO "Subscription"(org) VALUES (NEW.id);
 RETURN NEW;
END $$;
CREATE TRIGGER relay_new_subscription AFTER INSERT ON "Organisation" FOR EACH ROW EXECUTE FUNCTION relay_new_subscription();
INSERT INTO "Subscription"(org,status,due,usage)
SELECT o.id,'Legacy',NULL,jsonb_build_object(
 'members',(SELECT count(*) FROM "Membership" WHERE org=o.id AND active),
 'contacts',(SELECT count(*) FROM "Contact" WHERE org=o.id AND NOT archived AND merged IS NULL),
 'bots',(SELECT count(*) FROM "Chatbot" WHERE org=o.id),
 'conversations',(SELECT count(*) FROM "BotThread" WHERE org=o.id),
 'campaigns',(SELECT count(*) FROM "Campaign" WHERE org=o.id AND state<>'Archived'),
 'storage',(SELECT coalesce(sum(octet_length(body)),0) FROM "KnowledgeSource" WHERE org=o.id),
 'messages',(SELECT count(*) FROM "BotThread" b CROSS JOIN LATERAL jsonb_array_elements(b.messages) x WHERE b.org=o.id AND x->>'role'='Bot' AND left(x->>'at',7)=to_char(now() AT TIME ZONE 'UTC','YYYY-MM')),
 'runs',(SELECT count(*) FROM "FlowRun" WHERE org=o.id AND metered AND created>=date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),
 'api',0
) FROM "Organisation" o;
CREATE FUNCTION relay_effective(s "Subscription") RETURNS text LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN s.status IN ('Trial','Grace','Cancelling') AND s.due<=now() THEN 'Free'
 WHEN s.status='Active' AND s.due+interval '3 days'<=now() THEN 'Free' ELSE s.tier END
$$;
CREATE FUNCTION relay_meter(workspace_id text, metric text, delta bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE s "Subscription"; cap bigint; n bigint; month_key text:=to_char(now() AT TIME ZONE 'UTC','YYYY-MM');
BEGIN
 IF delta=0 THEN RETURN; END IF;
 SELECT * INTO s FROM "Subscription" WHERE org=workspace_id FOR UPDATE;
 IF NOT FOUND THEN
  IF delta<0 THEN RETURN; END IF;
  RAISE EXCEPTION 'Subscription missing';
 END IF;
 IF s.bucket<>month_key THEN s.usage:=s.usage-'messages'-'runs'-'api'; END IF;
 SELECT (caps->>metric)::bigint INTO cap FROM "PlanQuota" WHERE tier=relay_effective(s);
 n:=greatest(0,coalesce((s.usage->>metric)::bigint,0)+delta);
 IF delta>0 AND (cap IS NULL OR n>cap) THEN RAISE EXCEPTION 'RELAY_QUOTA_%',metric; END IF;
 UPDATE "Subscription" SET bucket=month_key,usage=jsonb_set(s.usage,ARRAY[metric],to_jsonb(n)) WHERE org=workspace_id;
END $$;
CREATE FUNCTION relay_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE before_row jsonb; after_row jsonb; amount bigint; k text:=TG_ARGV[0]; workspace_id text;
BEGIN
 IF TG_OP<>'INSERT' THEN before_row:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN after_row:=to_jsonb(NEW); END IF;
 workspace_id:=coalesce(after_row->>'org',before_row->>'org');
 IF k='members' THEN amount:=coalesce((after_row->>'active')::boolean::int,0)-coalesce((before_row->>'active')::boolean::int,0);
 ELSIF k='contacts' THEN amount:=coalesce((after_row->>'archived'='false' AND after_row->>'merged' IS NULL)::int,0)-coalesce((before_row->>'archived'='false' AND before_row->>'merged' IS NULL)::int,0);
 ELSIF k='campaigns' THEN amount:=coalesce((after_row->>'state'<>'Archived')::int,0)-coalesce((before_row->>'state'<>'Archived')::int,0);
 ELSIF k='storage' THEN amount:=coalesce(octet_length(after_row->>'body'),0)-coalesce(octet_length(before_row->>'body'),0);
 ELSE amount:=(after_row IS NOT NULL)::int-(before_row IS NOT NULL)::int; END IF;
 PERFORM relay_meter(workspace_id,k,amount);
 IF k='conversations' AND after_row IS NOT NULL THEN
  SELECT count(*) INTO amount FROM jsonb_array_elements(after_row->'messages') WITH ORDINALITY AS m(line,i)
    WHERE i>coalesce(jsonb_array_length(before_row->'messages'),0) AND line->>'role'='Bot';
  PERFORM relay_meter(workspace_id,'messages',amount);
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER relay_seats AFTER INSERT OR DELETE OR UPDATE OF active ON "Membership" FOR EACH ROW EXECUTE FUNCTION relay_capacity('members');
CREATE TRIGGER relay_contacts AFTER INSERT OR DELETE OR UPDATE OF archived,merged ON "Contact" FOR EACH ROW EXECUTE FUNCTION relay_capacity('contacts');
CREATE TRIGGER relay_bots AFTER INSERT OR DELETE ON "Chatbot" FOR EACH ROW EXECUTE FUNCTION relay_capacity('bots');
CREATE TRIGGER relay_threads AFTER INSERT OR DELETE OR UPDATE OF messages ON "BotThread" FOR EACH ROW EXECUTE FUNCTION relay_capacity('conversations');
CREATE TRIGGER relay_campaigns AFTER INSERT OR DELETE OR UPDATE OF state ON "Campaign" FOR EACH ROW EXECUTE FUNCTION relay_capacity('campaigns');
CREATE TRIGGER relay_storage AFTER INSERT OR DELETE OR UPDATE OF body ON "KnowledgeSource" FOR EACH ROW EXECUTE FUNCTION relay_capacity('storage');
