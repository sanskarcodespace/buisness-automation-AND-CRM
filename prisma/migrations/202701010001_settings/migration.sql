ALTER TABLE "Organisation" ADD COLUMN archived boolean NOT NULL DEFAULT false, ADD COLUMN revision integer NOT NULL DEFAULT 0;
ALTER TABLE "Membership" ADD COLUMN preferences jsonb NOT NULL DEFAULT '{}';
ALTER TABLE "User" ADD COLUMN factor text, ADD COLUMN pending text, ADD COLUMN recovery text[] NOT NULL DEFAULT '{}', ADD COLUMN counter bigint NOT NULL DEFAULT -1, ADD COLUMN revision integer NOT NULL DEFAULT 0;
ALTER TABLE "Session" ADD COLUMN device text NOT NULL DEFAULT '', ADD COLUMN sid text NOT NULL DEFAULT gen_random_uuid()::text;
CREATE UNIQUE INDEX "Session_sid_key" ON "Session"(sid);
ALTER TABLE "Notification" ADD COLUMN archived boolean NOT NULL DEFAULT false, ADD COLUMN category text NOT NULL DEFAULT 'General', ADD COLUMN release timestamptz NOT NULL DEFAULT now();
CREATE TABLE "AccessKey" (
 id text PRIMARY KEY, org text NOT NULL, uid text NOT NULL, name text NOT NULL, hash text UNIQUE NOT NULL, hint text NOT NULL,
 scope text NOT NULL, expires timestamptz NOT NULL, revoked timestamptz, used timestamptz,
 FOREIGN KEY (uid,org) REFERENCES "Membership"(uid,org) ON DELETE CASCADE
);
CREATE INDEX "AccessKey_org_idx" ON "AccessKey"(org);
CREATE FUNCTION relay_category(k text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT CASE split_part(k,':',1) WHEN 'lead' THEN 'CRM' WHEN 'follow' THEN 'CRM' WHEN 'workflow' THEN 'Workflows'
 WHEN 'inbox' THEN 'Inbox' WHEN 'campaign' THEN 'Campaigns' WHEN 'due' THEN 'Tasks' WHEN 'assigned' THEN 'Tasks'
 WHEN 'completed' THEN 'Tasks' WHEN 'welcome' THEN 'General' WHEN 'workspace' THEN 'General' ELSE 'Team' END
$$;
UPDATE "Notification" SET category=relay_category(key),release=created AT TIME ZONE 'UTC';
CREATE FUNCTION relay_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb; zone_name text; local_t timestamp; a time; b time;
BEGIN
 NEW.category:=relay_category(NEW.key);
 SELECT preferences,coalesce(nullif(preferences->>'zone',''),data->>'zone','UTC') INTO p,zone_name FROM "Membership" JOIN "BusinessProfile" USING(org) WHERE uid=NEW.uid AND org=NEW.org;
 IF (p->'muted') ? NEW.category THEN RETURN NULL; END IF;
 IF p->>'frequency'='Hourly' THEN NEW.release:=date_trunc('hour',now())+interval '1 hour'; END IF;
 local_t:=NEW.release AT TIME ZONE zone_name;
 a:=nullif(p->>'from','')::time; b:=nullif(p->>'until','')::time;
 IF (a<b AND local_t::time>=a AND local_t::time<b) OR (a>b AND (local_t::time>=a OR local_t::time<b)) THEN
 NEW.release:=(local_t::date+b+CASE WHEN local_t::time>=a AND a>b THEN interval '1 day' ELSE interval '0' END) AT TIME ZONE zone_name;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER relay_delivery BEFORE INSERT ON "Notification" FOR EACH ROW EXECUTE FUNCTION relay_delivery();
CREATE FUNCTION relay_updates() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='Campaign' THEN
 IF NEW.state IS DISTINCT FROM OLD.state THEN
 INSERT INTO "Notification"(org,uid,key,body) SELECT NEW.org,m.uid,'campaign:'||NEW.id||':'||NEW.version,'Campaign · '||coalesce(NEW.config->>'name','Campaign')||' · '||NEW.state FROM "Membership" m WHERE m.org=NEW.org AND active AND uid=NEW.actor AND NOT ('Campaigns'=ANY(denied)) ON CONFLICT DO NOTHING;
 END IF;
 ELSE
 IF NEW.inbound>0 AND (TG_OP='INSERT' OR NEW.inbound>OLD.inbound) THEN
 INSERT INTO "Notification"(org,uid,key,body) SELECT NEW.org,m.uid,'inbox:'||NEW.id||':'||NEW.inbound,'New incoming message · Inbox' FROM "Membership" m WHERE m.org=NEW.org AND active AND (m.uid=NEW.assignee OR (NEW.assignee IS NULL AND role IN ('OWNER','ADMIN','MANAGER'))) AND NOT ('Inbox'=ANY(denied)) ON CONFLICT DO NOTHING;
 END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER relay_campaign AFTER UPDATE OF state ON "Campaign" FOR EACH ROW EXECUTE FUNCTION relay_updates();
CREATE TRIGGER relay_inbox AFTER INSERT OR UPDATE OF inbound ON "BotThread" FOR EACH ROW EXECUTE FUNCTION relay_updates();
