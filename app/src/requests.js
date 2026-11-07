import { randomUUID } from "node:crypto";
import { buildReport, parseRange } from "./report.js";

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

function integer(value, name, max = Number.MAX_SAFE_INTEGER) {
  if (
    typeof value !== "string" ||
    !/^[0-9]+$/.test(value)
  ) {
    badRequest(`Invalid ${name}`);
  }

  const number = Number(value);

  if (
    !Number.isSafeInteger(number) ||
    number < 1 ||
    number > max
  ) {
    badRequest(`Invalid ${name}`);
  }

  return number;
}

function boolean(value, name) {
  if (value === undefined) return undefined;

  if (value !== "true" && value !== "false") {
    badRequest(`Invalid ${name}`);
  }

  return value === "true";
}

export function createRequestBrowser(makeReport = buildReport) {
  const cursors = new Map();

  return function browseRequests(snapshot, query) {
    const { from, to } = parseRange(query);

    const siteId = query.site_id === undefined
      ? undefined
      : integer(query.site_id, "site_id");

    const responderId = query.responder_id === undefined
      ? undefined
      : integer(query.responder_id, "responder_id");

    const late = boolean(query.late, "late");
    const within = boolean(query.within_target, "within_target");

    const sort = query.sort === undefined ? "id" : query.sort;

    const limit = query.limit === undefined
      ? 50
      : integer(query.limit, "limit", 200);

    const sorts = [
      "id",
      "-id",
      "response_business_minutes",
      "-response_business_minutes",
    ];

    if (!sorts.includes(sort)) {
      badRequest("Invalid sort");
    }

    // Bind cursors to the range, filters and sort.
    const signature = JSON.stringify([
      from, to, siteId, responderId, late, within, sort,
    ]);

    let rows;
    let offset = 0;

    if (query.cursor !== undefined) {
      if (typeof query.cursor !== "string") {
        badRequest("Invalid cursor");
      }

      const saved = cursors.get(query.cursor);

      if (!saved || saved.signature !== signature) {
        badRequest("Invalid cursor or changed filters");
      }

      rows = saved.rows;
      offset = saved.offset;
    } else {
      // Capture a stable result for this walk.
      rows = makeReport(snapshot, from, to).requests.filter(
        (row) =>
          (siteId === undefined || row.site_id === siteId) &&
          (
            responderId === undefined ||
            row.responder_id === responderId
          ) &&
          (late === undefined || row.completed_late === late) &&
          (within === undefined || row.within_target === within)
      );

      const descending = sort.startsWith("-");
      const field = descending ? sort.slice(1) : sort;

      rows.sort((a, b) => {
        const left = a[field];
        const right = b[field];

        // Nulls always come last.
        if (left === null && right === null) {
          return a.id - b.id;
        }

        if (left === null) return 1;
        if (right === null) return -1;

        const difference = left - right;

        // Break ties by ascending ID.
        return difference === 0
          ? a.id - b.id
          : descending ? -difference : difference;
      });
    }

    const data = rows.slice(offset, offset + limit);
    const nextOffset = offset + data.length;
    let next_cursor = null;

    if (nextOffset < rows.length) {
      next_cursor = randomUUID();

      cursors.set(next_cursor, {
        rows,
        offset: nextOffset,
        signature,
      });
    }

    return { data, next_cursor };
  };
}

export const browseRequests = createRequestBrowser();

const CSV_COLUMNS = [
  "id",
  "site_id",
  "responder_id",
  "responder",
  "response_business_minutes",
  "within_target",
  "completed_late",
];

function csvCell(value) {
  if (value === null || value === undefined) return "";

  const text = String(value);

  // Escape commas, quotes and line breaks.
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

export function exportRequestsCsv(
  snapshot,
  query,
  makeReport = buildReport
) {
  // Ignore client pagination parameters.
  const params = {
    ...query,
    limit: "200",
  };

  delete params.cursor;

  // Use a private browsing session for this export.
  const readPage = createRequestBrowser(makeReport);
  const lines = [CSV_COLUMNS.join(",")];

  let cursor = null;

  do {
    if (cursor !== null) {
      params.cursor = cursor;
    }

    const page = readPage(snapshot, params);

    for (const row of page.data) {
      lines.push(
        CSV_COLUMNS.map((column) => csvCell(row[column])).join(",")
      );
    }

    cursor = page.next_cursor;
  } while (cursor !== null);

  return lines.join("\r\n") + "\r\n";
}