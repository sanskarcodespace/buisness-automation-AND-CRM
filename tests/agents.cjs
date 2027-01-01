const assert = require("node:assert/strict");
const { agentLab } = require("../.test-build/agent-lab");
async function run() {
  process.env.NODE_ENV = "development";
  delete process.env.DATABASE_URL;
  const { selector } = require("../.test-build/agent-providers");
  const data = { evidence: [{ body: "Example" }] };
  process.env.RELAY_OPENAI_KEY = "synthetic";
  process.env.RELAY_GEMINI_KEY = "synthetic";
  assert.equal(
    await selector("OpenAI", "test", async () => ({
      choices: [{ message: { content: "0" } }],
    })).select(data),
    0,
  );
  assert.equal(
    await selector("Gemini", "test", async () => ({
      candidates: [{ content: { parts: [{ text: "0" }] } }],
    })).select(data),
    0,
  );
  assert.equal(
    await selector("OpenAI", "test", async () => ({
      choices: [{ message: { content: "Injected answer" } }],
    })).select(data),
    -1,
  );
  const { checks } = await agentLab();
  assert.ok(checks.length >= 18);
  console.log("PASS isolated agents", checks.length);
  process.env.NODE_ENV = "production";
  await assert.rejects(agentLab());
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
