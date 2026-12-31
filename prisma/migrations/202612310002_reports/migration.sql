CREATE TABLE "InsightReport" (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
 org text NOT NULL, uid text NOT NULL, name text NOT NULL,
 config jsonb NOT NULL, due timestamptz, snapshot jsonb,
 FOREIGN KEY(uid,org) REFERENCES "Membership"(uid,org) ON DELETE CASCADE
);
CREATE INDEX "InsightReport_owner" ON "InsightReport"(org,uid);
CREATE INDEX "InsightReport_due" ON "InsightReport"(due);
ALTER TABLE "BotThread" ADD COLUMN resolved timestamptz, ADD COLUMN escalated boolean DEFAULT false NOT NULL;
ALTER TABLE "FlowRun" ADD COLUMN finished timestamptz;
CREATE FUNCTION relay_thread_time() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.escalated := NEW.escalated OR NEW.state <> 'Bot';
 IF NEW.status <> 'Resolved' THEN NEW.resolved := NULL;
 ELSIF OLD.status IS DISTINCT FROM NEW.status THEN NEW.resolved := now(); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER relay_thread_change BEFORE INSERT OR UPDATE ON "BotThread" FOR EACH ROW EXECUTE FUNCTION relay_thread_time();
CREATE FUNCTION relay_run_time() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.finished := CASE WHEN NEW.state IN ('Completed','Failed') THEN clock_timestamp() END;
 RETURN NEW;
END $$;
CREATE TRIGGER relay_run_change BEFORE UPDATE OF state ON "FlowRun" FOR EACH ROW EXECUTE FUNCTION relay_run_time();
