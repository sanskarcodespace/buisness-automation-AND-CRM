CREATE TABLE "N8nConnection" (
 org text PRIMARY KEY REFERENCES "Organisation"(id) ON DELETE CASCADE,
 secret text, inbound text UNIQUE, target text, live boolean NOT NULL DEFAULT false,
 enabled timestamptz, checks jsonb NOT NULL DEFAULT '[]'
);
