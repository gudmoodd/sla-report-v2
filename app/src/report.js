import {
  localDate,
  businessMinutes,
  deadlineMs,
} from "./businessTime.js";

function isValidDate(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const ms = Date.parse(`${value}T00:00:00Z`);

  return (
    Number.isFinite(ms) &&
    new Date(ms).toISOString().slice(0, 10) === value
  );
}

export function parseRange(query) {
  const { from, to } = query;

  if (!isValidDate(from) || !isValidDate(to) || from > to) {
    const error = new Error(
      "Use valid from/to dates in YYYY-MM-DD order"
    );

    error.status = 400;
    throw error;
  }

  return { from, to };
}

function activeEvents(eventMap) {
  const events = [...(eventMap?.values() ?? [])];
  const ignored = new Set();

  // Ignore both sides of every revert.
  for (const event of events) {
    if (event.reverts_id != null) {
      ignored.add(event.id);
      ignored.add(event.reverts_id);
    }
  }

  return events
    .filter((event) => !ignored.has(event.id))
    .sort((a, b) => a.at - b.at || a.id - b.id);
}

export function buildReport(snapshot, from, to) {
  const requests = [];
  const responders = new Map();

  for (const request of snapshot.requests.values()) {
    // Exclude canceled, deleted and merged requests.
    if (
      request.status === "canceled" ||
      request.deleted_at != null ||
      request.merged_into_id != null
    ) {
      continue;
    }

    const site = snapshot.sites.get(request.site_id);

    if (!site) {
      throw new Error(`Missing site ${request.site_id}`);
    }

    const createdMs = Date.parse(request.created_at);
    const date = localDate(createdMs, site.timezone);

    if (date < from || date > to) {
      continue;
    }

    const events = activeEvents(
      snapshot.events.get(request.id)
    );

    // Select the first human processing event.
    const response = events.find(
      (event) =>
        event.status === "processing" &&
        event.actor_id != null
    );

    const completed = events.findLast(
      (event) => event.status === "complete"
    );

    const deadline = events.findLast(
      (event) => event.due_at != null
    );

    const minutes = response
      ? businessMinutes(
          createdMs,
          response.at * 1000,
          site,
          snapshot.holidays.get(site.id)
        )
      : null;

    const target =
      request.priority === "High"
        ? 60
        : request.priority === "Medium"
          ? 240
          : 480;

    const row = {
      id: request.id,
      site_id: request.site_id,
      responder_id: response?.actor_id ?? null,

      // Use the current staff name.
      responder: response
        ? snapshot.staff.get(response.actor_id)?.name ?? null
        : null,

      response_business_minutes: minutes,

      within_target:
        minutes === null ? null : minutes <= target,

      completed_late:
        completed && deadline
          ? completed.at * 1000 >
            deadlineMs(deadline.due_at, site.timezone)
          : null,
    };

    requests.push(row);

    // Aggregate by responder.
    if (row.responder_id !== null) {
      let summary = responders.get(row.responder_id);

      if (!summary) {
        summary = {
          id: row.responder_id,
          name: row.responder,
          requests: 0,
          within_target: 0,
          completed_late: 0,
        };

        responders.set(summary.id, summary);
      }

      summary.requests++;

      if (row.within_target === true) {
        summary.within_target++;
      }

      if (row.completed_late === true) {
        summary.completed_late++;
      }
    }
  }

  return {
    from,
    to,
    requests,
    responders: [...responders.values()],
  };
}