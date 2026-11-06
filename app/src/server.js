import { createApp } from "./app.js";
// import { HelpdeskClient } from "./helpdesk.js";
import { startSync } from "./sync.js";

const port = Number(process.env.PORT || 8080);

createApp().listen(port, "0.0.0.0", () => {
  console.log(`listening on http://0.0.0.0:${port}`);
});
 startSync();
// async function checkHelpdesk() {
//   const client = new HelpdeskClient();

//   const sites = await client.get("/v1/sites");
//   console.log("Sites:", sites.data.length);

//   const staff = await client.get("/v1/staff");
//   console.log("Staff:", staff.data.length);

//   for (const site of sites.data) {
//     const holidays = await client.get(
//       `/v1/sites/${site.id}/holidays`
//     );

//     console.log({
//       site_id: site.id,
//       timezone: site.timezone,
//       business_hours: site.business_hours,
//       holidays: holidays.data.length,
//     });
//   }

//   const changes = await client.get("/v1/changes", {
//     limit: 500,
//   });

//   console.log("Change feed:", {
//     count: changes.data.length,
//     has_more: changes.has_more,
//     types: [...new Set(changes.data.map((item) => item.type))],
//   });
// }

// checkHelpdesk().catch((error) => {
//   console.error("Helpdesk connection check failed:", error.message);
// });