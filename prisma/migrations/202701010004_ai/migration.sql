CREATE TABLE "AiSettings" (
 org text PRIMARY KEY REFERENCES "Organisation"(id) ON DELETE CASCADE,
 config jsonb NOT NULL DEFAULT '{}', secrets jsonb NOT NULL DEFAULT '{}',
 version integer NOT NULL DEFAULT 0
);
CREATE TABLE "AiUsage" (
 id text PRIMARY KEY, org text NOT NULL REFERENCES "Organisation"(id) ON DELETE CASCADE,
 bot text, vendor text NOT NULL, model text NOT NULL, purpose text NOT NULL,
 status text NOT NULL, "tokensIn" integer, "tokensOut" integer, cost double precision,
 reserve double precision NOT NULL DEFAULT 0, created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "AiUsage_org_created_idx" ON "AiUsage"(org,created);
CREATE INDEX "AiUsage_org_bot_idx" ON "AiUsage"(org,bot);
