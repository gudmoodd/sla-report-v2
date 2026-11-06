import test from "node:test";
import assert from "node:assert/strict";

import { buildReport, parseRange } from "../src/report.js";
import { businessMinutes } from "../src/businessTime.js";

const unix = (value) => Date.parse(value) / 1000;

function fixture(overrides = {}, events = []) {
  const request = {
    id: 1,
    site_id: 11,
    status: "processing",
    priority: "High",
    created_at: "2026-10-05T00:00:00Z",
    deleted_at: null,
    merged_into_id: null,
    ...overrides,
  };

  const businessHours = Object.fromEntries(
    ["mon", "tue", "wed", "thu", "fri"].map((day) => [
      day,
      { open: "08:00", close: "18:00" },
    ])
  );

  return {
    requests: new Map([[1, request]]),
    events: new Map([
      [1, new Map(events.map((event) => [event.id, event]))],
    ]),
    sites: new Map([
      [11, {
        id: 11,
        timezone: "Asia/Singapore",
        business_hours: businessHours,
      }],
    ]),
    holidays: new Map([[11, new Set()]]),
    staff: new Map([
      [304, { id: 304, name: "Current Name" }],
    ]),
  };
}

function report(snapshot) {
  return buildReport(snapshot, "2026-10-01", "2026-10-31");
}

function response(at, extra = {}) {
  return {
    id: 10,
    status: "processing",
    actor_id: 304,
    actor_name: "Old Name",
    at: unix(at),
    reverts_id: null,
    ...extra,
  };
}

test("ignores System and uses the current responder name", () => {
  const data = report(fixture({}, [
    response("2026-10-05T00:10:00Z", {
      id: 9,
      actor_id: null,
    }),
    response("2026-10-05T01:00:00Z"),
  ]));

  const row = data.requests[0];

  assert.equal(row.responder_id, 304);
  assert.equal(row.responder, "Current Name");
  assert.equal(row.response_business_minutes, 60);
  assert.equal(row.within_target, true);

  assert.deepEqual(data.responders, [{
    id: 304,
    name: "Current Name",
    requests: 1,
    within_target: 1,
    completed_late: 0,
  }]);
});

test("ignores both the reverted and reverting events", () => {
  const data = report(fixture({}, [
    response("2026-10-05T01:00:00Z"),
    response("2026-10-05T02:00:00Z", {
      id: 11,
      reverts_id: 10,
    }),
  ]));

  const row = data.requests[0];

  assert.equal(row.responder_id, null);
  assert.equal(row.responder, null);
  assert.equal(row.response_business_minutes, null);
  assert.equal(row.within_target, null);
  assert.equal(row.completed_late, null);
  assert.deepEqual(data.responders, []);
});

test("excludes canceled, deleted and merged requests", () => {
  for (const patch of [
    { status: "canceled" },
    { deleted_at: "2026-10-06T00:00:00Z" },
    { merged_into_id: 99 },
  ]) {
    assert.equal(report(fixture(patch)).requests.length, 0);
  }
});

test("filters creation dates in the site's timezone", () => {
  const snapshot = fixture({
    created_at: "2026-09-30T17:00:00Z",
  });

  const data = buildReport(
    snapshot,
    "2026-10-01",
    "2026-10-01"
  );

  assert.equal(data.requests.length, 1);
});

test("uses the latest deadline even after completion", () => {
  const snapshot = fixture({}, [
    response("2026-10-05T01:00:00Z", {
      due_at: "05/10/2026 10:00",
    }),
    {
      id: 11,
      status: "complete",
      at: unix("2026-10-05T02:00:00Z"),
    },
    {
      id: 12,
      status: "pending",
      at: unix("2026-10-05T03:00:00Z"),
    },
  ]);

  // Completion exactly at the deadline is not late.
  assert.equal(
    report(snapshot).requests[0].completed_late,
    false
  );

  snapshot.events.get(1).set(13, {
    id: 13,
    status: "pending",
    at: unix("2026-10-05T04:00:00Z"),
    due_at: "05/10/2026 09:00",
  });

  assert.equal(
    report(snapshot).requests[0].completed_late,
    true
  );
});

test("applies priority targets and clamps earlier responses", () => {
  for (const [priority, expected] of [
    ["High", false],
    ["Medium", true],
    ["Low", true],
    [null, true],
  ]) {
    const data = report(fixture({ priority }, [
      response("2026-10-05T04:00:00Z"),
    ]));

    assert.equal(data.requests[0].within_target, expected);
  }

  const data = report(fixture({}, [
    response("2026-10-04T23:00:00Z"),
  ]));

  assert.equal(data.requests[0].response_business_minutes, 0);
});

test("counts business hours across weekends and holidays", () => {
  const snapshot = fixture();
  const site = snapshot.sites.get(11);

  // Friday 17:30 to Monday 08:30, Singapore time.
  const start = Date.parse("2026-10-09T09:30:00Z");
  const end = Date.parse("2026-10-12T00:30:00Z");

  assert.equal(businessMinutes(start, end, site), 60);

  assert.equal(
    businessMinutes(
      start,
      end,
      site,
      new Set(["2026-10-12"])
    ),
    30
  );
});

test("sums seconds before flooring to minutes", () => {
  const site = fixture().sites.get(11);

  // Forty seconds before closing, twenty after opening.
  assert.equal(
    businessMinutes(
      Date.parse("2026-10-05T09:59:20Z"),
      Date.parse("2026-10-06T00:00:20Z"),
      site
    ),
    1
  );
});

test("rejects missing, invalid and reversed date ranges", () => {
  for (const query of [
    {},
    { from: "2026-02-30", to: "2026-10-31" },
    { from: "2026-10-31", to: "2026-10-01" },
    { from: ["2026-10-01"], to: "2026-10-31" },
  ]) {
    assert.throws(
      () => parseRange(query),
      (error) => error.status === 400
    );
  }
});