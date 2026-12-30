CREATE TABLE "Campaign" (
 org text NOT NULL REFERENCES "Organisation"(id) ON DELETE CASCADE,
 id text PRIMARY KEY, actor text NOT NULL, config jsonb NOT NULL, state text NOT NULL,
 version integer NOT NULL DEFAULT 0, due timestamptz, step integer NOT NULL DEFAULT 0,
 cycle integer NOT NULL DEFAULT 0, audience jsonb NOT NULL DEFAULT '[]', issue text NOT NULL DEFAULT '',
 modified timestamptz NOT NULL DEFAULT now(), UNIQUE(org,id));
CREATE INDEX ON "Campaign"(state,due);
CREATE INDEX ON "Campaign"(org,modified);
CREATE TABLE "CampaignReceipt" (
 org text NOT NULL, campaign text NOT NULL, recipient text NOT NULL, cycle integer NOT NULL, step integer NOT NULL,
 result jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(campaign,recipient,cycle,step),
 FOREIGN KEY(org,campaign) REFERENCES "Campaign"(org,id) ON DELETE CASCADE);
CREATE INDEX ON "CampaignReceipt"(org,recipient,created);
CREATE TABLE "CampaignAsset"(
 org text NOT NULL REFERENCES "Organisation"(id) ON DELETE CASCADE,
 kind text NOT NULL, name text NOT NULL, data jsonb NOT NULL, PRIMARY KEY(org,kind,name));
