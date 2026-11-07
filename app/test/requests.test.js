import test from "node:test";
import assert from "node:assert/strict";
import { createRequestBrowser, exportRequestsCsv } from "../src/requests.js";

const query = {
  from: "2026-10-01",
  to: "2026-10-31",
};

function fixture() {
  let rows = [
    {
      id: 1, site_id: 11, responder_id: 304,
      response_business_minutes: 20,
      completed_late: false, within_target: true,
    },
    {
      id: 2, site_id: 11, responder_id: null,
      response_business_minutes: null,
      completed_late: null, within_target: null,
    },
    {
      id: 3, site_id: 11, responder_id: 304,
      response_business_minutes: 20,
      completed_late: true, within_target: false,
    },
    {
      id: 4, site_id: 12, responder_id: 305,
      response_business_minutes: 5,
      completed_late: false, within_target: true,
    },
  ];

  const browse = createRequestBrowser(() => ({
    requests: rows.map((row) => ({ ...row })),
  }));

  return {
    browse,
    replace: (next) => { rows = next; },
  };
}

const ids = (result) => result.data.map((row) => row.id);

test("supports every sort with nulls last and ID ties", () => {
  const { browse } = fixture();

  for (const [sort, expected] of [
    ["id", [1, 2, 3, 4]],
    ["-id", [4, 3, 2, 1]],
    ["response_business_minutes", [4, 1, 3, 2]],
    ["-response_business_minutes", [1, 3, 4, 2]],
  ]) {
    assert.deepEqual(
      ids(browse({}, { ...query, sort })),
      expected
    );
  }
});

test("supports all filters and excludes null boolean values", () => {
  const { browse } = fixture();

  for (const [filters, expected] of [
    [{ site_id: "12" }, [4]],
    [{ responder_id: "304" }, [1, 3]],
    [{ late: "true" }, [3]],
    [{ late: "false" }, [1, 4]],
    [{ within_target: "true" }, [1, 4]],
    [{ within_target: "false" }, [3]],
    [{ site_id: "11", late: "false" }, [1]],
  ]) {
    assert.deepEqual(
      ids(browse({}, { ...query, ...filters })),
      expected
    );
  }
});

test("keeps snapshot paging stable while source data changes", () => {
  const { browse, replace } = fixture();

  const first = browse({}, { ...query, limit: "2" });
  assert.deepEqual(ids(first), [1, 2]);

  replace([]);

  const second = browse({}, {
    ...query,
    limit: "2",
    cursor: first.next_cursor,
  });

  assert.deepEqual(ids(second), [3, 4]);
  assert.equal(second.next_cursor, null);
});

test("rejects invalid parameters and unknown cursors", () => {
  const { browse } = fixture();

  for (const invalid of [
    { limit: "0" },
    { limit: "201" },
    { site_id: "abc" },
    { responder_id: "-1" },
    { late: "yes" },
    { within_target: "1" },
    { sort: "name" },
    { cursor: "not-issued" },
  ]) {
    assert.throws(
      () => browse({}, { ...query, ...invalid }),
      (error) => error.status === 400
    );
  }
});

test("CSV exports all matching rows and ignores pagination", () => {
  const rows = Array.from({ length: 205 }, (_, index) => ({
    id: index + 1,
    site_id: 11,
    responder_id: 304,
    responder: "Benjamin Tan",
    response_business_minutes: 20,
    within_target: true,
    completed_late: false,
  }));

  rows.push({
    ...rows[0],
    id: 999,
    site_id: 12,
  });

  const csv = exportRequestsCsv({}, {
    ...query,
    site_id: "11",
    sort: "-id",
    limit: "invalid",
    cursor: "not-issued",
  }, () => ({ requests: rows }));

  const lines = csv.trimEnd().split("\r\n");

  assert.equal(lines.length, 206);
  assert.equal(lines[1].split(",")[0], "205");
  assert.equal(lines.at(-1).split(",")[0], "1");

  assert.equal(
    lines[0],
    "id,site_id,responder_id,responder," +
    "response_business_minutes,within_target,completed_late"
  );
});

test("CSV escapes names and preserves booleans and nulls", () => {
  const csv = exportRequestsCsv({}, query, () => ({
    requests: [
      {
        id: 1,
        site_id: 11,
        responder_id: 304,
        responder: 'Tan, "Ben"',
        response_business_minutes: 0,
        within_target: false,
        completed_late: null,
      },
      {
        id: 2,
        site_id: 11,
        responder_id: null,
        responder: null,
        response_business_minutes: null,
        within_target: null,
        completed_late: null,
      },
    ],
  }));

  assert.ok(
    csv.includes('1,11,304,"Tan, ""Ben""",0,false,\r\n')
  );

  assert.ok(csv.includes("2,11,,,,,\r\n"));
});