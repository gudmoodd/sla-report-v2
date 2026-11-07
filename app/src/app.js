import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { store } from "./sync.js";
import { buildReport, parseRange } from "./report.js";
import { browseRequests, exportRequestsCsv } from "./requests.js";

const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();

  app.use(express.static(path.join(here, "..", "public")));

  app.get("/health", (req, res) => {
    res.json({ ok: true });
  });

  app.get("/ready", (req, res) => {
    const ready = store.dataLoaded && store.current !== null;

    res.status(ready ? 200 : 503).json({ ready });
  });

  app.get("/api/requests", (req, res) => {
    // TODO: implement filters, sorting and cursor pagination.
    try{
      if (!store.dataLoaded || !store.current) {
        return res.status(503).json({
          error: "Data is loading",
        });
      }

      return res.json(browseRequests(store.current, req.query));
    } catch (error) {
      if (error.status === 400) {
        return res.status(400).json({
          error: error.message,
        });
      }

      console.error(error);

      return res.status(500).json({
        error: "Internal server error",
      });
    }
  });

  app.get("/api/sla-report", (req, res) => {
    try {
      // Validate the requested date range.
      const { from, to } = parseRange(req.query);

      if (!store.dataLoaded || !store.current) {
        return res.status(503).json({
          error: "Data is loading",
        });
      }

      // Build the report from synchronized data.
      const report = buildReport(store.current, from, to);

      return res.json(report);
    } catch (error) {
      if (error.status === 400) {
        return res.status(400).json({
          error: error.message,
        });
      }

      console.error(error);

      return res.status(500).json({
        error: "Internal server error",
      });
    }
  });

  app.get("/api/requests.csv", (req, res) => {
  try {
    if (!store.dataLoaded || !store.current) {
      return res.status(503).json({
        error: "Data is loading",
      });
    }

    const csv = exportRequestsCsv(store.current, req.query);

    res.set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="requests.csv"',
    });

    return res.send(csv);
  } catch (error) {
    if (error.status === 400) {
      return res.status(400).json({
        error: error.message,
      });
    }

    console.error(error);

    return res.status(500).json({
      error: "Internal server error",
    });
  }
});

  return app;
}