const assert = require("node:assert/strict");
const {
  samples,
  analyze,
  values,
} = require("../.test-build/plots/desk/analytics");
const { localDay, shift } = require("../.test-build/plots/lib/board-model");
const today = "2026-12-30";
assert.equal(localDay("Asia/Kolkata", new Date("2026-12-29T23:00:00Z")), today);
const data = samples(today);
const empty = analyze([], today, today);
assert.deepEqual(empty.now, Array(8).fill(0));
assert.equal(empty.series.length, 24);
for (const length of [1, 7, 30, 90]) {
  const view = analyze(data, shift(today, 1 - length), today);
  assert.equal(
    view.series.reduce((sum, r) => sum + r.Conversations, 0),
    view.rows.length,
  );
  assert.equal(
    view.series.reduce((sum, r) => sum + r.Revenue, 0),
    view.now[7],
  );
  assert.deepEqual(
    view.old,
    values(data.filter((r) => r.date >= view.from && r.date <= view.to)),
  );
  assert.ok(view.now[3] <= view.now[2] && view.now[2] <= view.now[1]);
}
console.log(
  "Analytics, comparison windows, revenue totals and local timezone passed",
);

const cohort = {
  date: today,
  hour: 9,
  count: 1,
  qualified: true,
  won: 5250000,
  wins: 1,
};
const live = analyze([], today, today, [cohort]);
assert.deepEqual(live.now, [0, 1, 1, 1, 100, 0, 0, 5250000]);
assert.equal(live.series[9].Revenue, 5250000);
assert.equal(live.series[9].Leads, 1);
