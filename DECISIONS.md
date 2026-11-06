# DECISIONS

Write in English. Short bullet points are fine. Reviewers read this file alongside your code.
Start time: Friday 6 November 2PM. 
End time: Friday 6 November 5PM

## What I assumed

<!-- Anything the brief did not say that you had to decide. -->
When events have the same timestamp, I use ascending event ID as the tie-breaker. The rules do not specify this case.

Browsing uses a snapshot taken on the first page. Next pages keep that snapshot; starting a new search shows the latest synchronized data.

I group responders by staff ID, not name. Two staff members in the practice data share the name Marcus Lee.

## What I found in the API or data

<!-- Anything that did not match the docs, or surprised you, and how you handled it. -->
The change feed provided request and event data, so I used it for the initial load and ongoing updates instead of fetching events separately for every request.

Change items can repeat. I store requests and events by ID so repeated items do not create duplicates.

The sites have different working schedules. Jakarta includes Saturday mornings, while the other two sites are closed on Saturdays.

Dates use several formats: request timestamps are ISO strings, event timestamps are Unix seconds, and deadlines are local date-time strings. I handle these separately.

Loading the full history takes noticeably longer than serving a report. In local measurements after loading, October returned in about 0.265 seconds and May–October in about 0.699 seconds.

## How I used AI

<!-- Which tools, what you asked, what came back wrong, what you changed. "I didn't use AI" is fine too. -->
I used ChatGPT to help interpret the requirements, draft implementation code and tests, explain unfamiliar code, and debug errors.

AI assistance covered the API client, synchronization, business-time calculations, report logic, cursor pagination, and frontend rendering.

Some suggested changes replaced whole starter files. I chose to keep the starter structure and fill in its TODO sections where practical.

During integration, I encountered a misplaced continue, a duplicate import, and inconsistent file/export names. I used the error messages and AI explanations to correct them.

I ran the resulting code locally and checked the report, filters, empty results, and next-page navigation. All 14 tests currently pass. These checks do not establish that every edge case is covered.

## Trade-offs and what I would do next

<!-- What you left out to stay within 3 hours, and what you would do with more time. -->
I used ChatGPT to help interpret the requirements, draft implementation code and tests, explain unfamiliar code, and debug errors.

AI assistance covered the API client, synchronization, business-time calculations, report logic, cursor pagination, and frontend rendering.

Some suggested changes replaced whole starter files. I chose to keep the starter structure and fill in its TODO sections where practical.

During integration, I encountered a misplaced continue, a duplicate import, and inconsistent file/export names. I used the error messages and AI explanations to correct them.

I ran the resulting code locally and checked the report, filters, empty results, and next-page navigation. All 14 tests currently pass. These checks do not establish that every edge case is covered.

Trade-offs and what I would do next

I kept data in memory to avoid database setup within the time limit. Restarting the app requires a full reload, and existing browsing cursors are lost.

Snapshot pagination makes page navigation stable, but snapshots and cursors are not yet cleaned up. I would add a documented retention policy and memory limits.

Synchronization polls for changes approximately every 10 seconds after catching up and respects API retry delays. I have not independently verified the full 60-second update requirement against a controlled upstream change.

A local restart-to-ready check took 87.81 seconds, including the restart command and polling overhead. This was below the eight-minute limit.

The time conversion handles the site's timezone, but ambiguous local times during daylight-saving transitions need an explicit policy and more tests.

With more time, I would add synchronization tests for duplicate changes, expired cursors, and interrupted requests, plus broader timezone and HTTP endpoint tests.

I kept the interface simple and focused on the required report and browsing controls.