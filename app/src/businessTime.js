const formatters = new Map();
const wallTimes = new Map();

function partsAt(ms, zone) {
  if (!formatters.has(zone)) {
    formatters.set(
      zone,
      new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      })
    );
  }

  return Object.fromEntries(
    formatters
      .get(zone)
      .formatToParts(new Date(ms))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value])
  );
}

// Return the site's local date as YYYY-MM-DD.
export function localDate(ms, zone) {
  const p = partsAt(ms, zone);
  return `${p.year}-${p.month}-${p.day}`;
}

// Convert local date and time to Unix milliseconds.
export function wallClockMs(date, time, zone) {
  const key = `${zone}|${date}|${time}`;

  if (wallTimes.has(key)) {
    return wallTimes.get(key);
  }

  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);

  const target = Date.UTC(
    year, month - 1, day, hour, minute
  );

  let guess = target;

  for (let i = 0; i < 4; i++) {
    const p = partsAt(guess, zone);

    const actual = Date.UTC(
      Number(p.year),
      Number(p.month) - 1,
      Number(p.day),
      Number(p.hour),
      Number(p.minute),
      Number(p.second)
    );

    const difference = target - actual;

    if (difference === 0) {
      wallTimes.set(key, guess);
      return guess;
    }

    guess += difference;
  }

  throw new Error(`Invalid local time: ${date} ${time} ${zone}`);
}

// Parse deadline: DD/MM/YYYY HH:mm.
export function deadlineMs(value, zone) {
  const [date, time] = value.split(" ");
  const [day, month, year] = date.split("/");

  return wallClockMs(
    `${year}-${month}-${day}`,
    time,
    zone
  );
}

export function businessMinutes(
  startMs,
  endMs,
  site,
  holidays = new Set()
) {
  if (endMs <= startMs) return 0;

  const first = localDate(startMs, site.timezone);
  const last = localDate(endMs, site.timezone);

  // Iterate calendar dates using UTC labels.
  let day = Date.parse(`${first}T00:00:00Z`);
  let totalMs = 0;

  const weekdays = [
    "sun", "mon", "tue", "wed", "thu", "fri", "sat",
  ];

  while (true) {
    const calendarDay = new Date(day);
    const date = calendarDay.toISOString().slice(0, 10);

    if (date > last) break;

    const weekday = weekdays[calendarDay.getUTCDay()];
    const hours = site.business_hours[weekday];

    if (hours && !holidays.has(date)) {
      const open = wallClockMs(
        date, hours.open, site.timezone
      );

      const close = wallClockMs(
        date, hours.close, site.timezone
      );

      totalMs += Math.max(
        0,
        Math.min(endMs, close) - Math.max(startMs, open)
      );
    }

    day += 86_400_000;
  }

  // Sum all intervals before flooring to minutes.
  return Math.floor(totalMs / 60_000);
}