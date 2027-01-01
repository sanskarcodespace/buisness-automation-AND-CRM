CREATE TABLE "AgentVersion" (
 org text NOT NULL, bot text NOT NULL, revision integer NOT NULL,
 config jsonb NOT NULL, operation text NOT NULL, actor text NOT NULL,
 created timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(org,bot,revision),
 FOREIGN KEY(org,bot) REFERENCES "Chatbot"(org,id) ON DELETE CASCADE
);
CREATE TABLE "AgentDecision" (
 org text NOT NULL, thread text NOT NULL, turn integer NOT NULL,
 operation text NOT NULL, actor text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(org,thread,turn,operation),
 FOREIGN KEY(org,thread) REFERENCES "BotThread"(org,id) ON DELETE CASCADE
);
