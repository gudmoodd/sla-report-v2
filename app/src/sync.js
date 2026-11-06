import { HelpdeskClient } from "./helpdesk.js";

const sleep = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

export const store = {
  dataLoaded: false,
  current: null,
  lastSyncedAt: null,
};

function createSnapshot() {
  return {
    sites: new Map(),
    holidays: new Map(),
    staff: new Map(),
    requests: new Map(),
    events: new Map(),
  };
}

async function loadReferenceData(client, snapshot) {
  const sites = await client.get("/v1/sites");

  for (const site of sites.data) {
    snapshot.sites.set(site.id, site);

    const holidays = await client.get(
      `/v1/sites/${site.id}/holidays`
    );

    snapshot.holidays.set(
      site.id,
      new Set(
        holidays.data.map(({ date }) => {
          const [day, month, year] = date.split("/");
          return `${year}-${month}-${day}`;
        })
      )
    );
  }

  const staff = await client.get("/v1/staff");

  for (const person of staff.data) {
    snapshot.staff.set(person.id, person);
  }
}

function applyChange(snapshot, change) {
  // request is the current state of the reuest
  if (change.request) {
    snapshot.requests.set(change.request.id, change.request);
  }

  if (change.event) {
    const requestId = change.request_id;
    let events = snapshot.events.get(requestId);

    if (!events) {
      events = new Map();
      snapshot.events.set(requestId, events);
    }

    // repeated request have same id, not duplicate
    events.set(change.event.id, change.event);
  }

  if (change.staff) {
    snapshot.staff.set(change.staff.id, change.staff);
  }
}

export function startSync() {
  const client = new HelpdeskClient();

  let stopped = false;
  let cursor;
  let snapshot = null;

  async function run() {
    while (!stopped) {
      try {
        if (!snapshot) {
          const initialSnapshot = createSnapshot();

          await loadReferenceData(client, initialSnapshot);

          snapshot = initialSnapshot;
          cursor = undefined;
        }

        let hasMore;

        do {
          const page = await client.get("/v1/changes", {
            cursor,
            limit: 500,
          });

          if (
            !Array.isArray(page.data) ||
            typeof page.next_cursor !== "string" ||
            typeof page.has_more !== "boolean"
          ) {
            throw new Error("Unexpected change feed response");
          }

          for (const change of page.data) {
            applyChange(snapshot, change);
          }

          // cursor only advances if all changes proccessed
          cursor = page.next_cursor;
          hasMore = page.has_more;

          if (hasMore) {
            await sleep(100);
          }
        } while (hasMore && !stopped);

        if (stopped) return;

        // Firstime synced after read all feeds
        store.current = snapshot;
        store.dataLoaded = true;
        store.lastSyncedAt = new Date().toISOString();

        console.log("Sync complete:", {
          requests: snapshot.requests.size,
          events: [...snapshot.events.values()].reduce(
            (total, events) => total + events.size,
            0
          ),
          syncedAt: store.lastSyncedAt,
        });

        await sleep(10_000);
      } catch (error) {
        console.error("Sync failed:", error.message);

        if (error.status === 410) {
          // outdated cursor, reload the data from scratch
          snapshot = null;
          cursor = undefined;
          store.dataLoaded = false;
        }

        await sleep(5_000);
      }
    }
  }

  void run();

  return () => {
    stopped = true;
  };
}