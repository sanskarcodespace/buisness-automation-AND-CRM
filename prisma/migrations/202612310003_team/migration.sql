ALTER TABLE "Membership" ADD COLUMN active boolean NOT NULL DEFAULT true, ADD COLUMN available boolean NOT NULL DEFAULT true, ADD COLUMN alias text NOT NULL DEFAULT '', ADD COLUMN department text NOT NULL DEFAULT '', ADD COLUMN squad text NOT NULL DEFAULT '', ADD COLUMN denied text[] NOT NULL DEFAULT '{}', ADD COLUMN visited timestamptz;
ALTER TABLE "Invitation" ADD COLUMN revoked timestamptz;
ALTER TABLE "Organisation" ADD COLUMN rotation integer NOT NULL DEFAULT 0, ADD COLUMN units jsonb NOT NULL DEFAULT '[]';
CREATE TABLE "TeamPost" (id text PRIMARY KEY,org text NOT NULL,uid text NOT NULL,parent text,body text NOT NULL, mentions text[] NOT NULL DEFAULT '{}',created timestamptz NOT NULL DEFAULT now(),FOREIGN KEY(uid,org) REFERENCES "Membership"(uid,org) ON DELETE CASCADE, UNIQUE(org,id), FOREIGN KEY(org,parent) REFERENCES "TeamPost"(org,id) ON DELETE CASCADE);
CREATE INDEX "TeamPost_recent" ON "TeamPost"(org,created);
CREATE INDEX "Membership_routing" ON "Membership"(org,active,available);
