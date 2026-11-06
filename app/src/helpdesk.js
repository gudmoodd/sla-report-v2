// Minimal helpdesk API client. Extend as needed.

const sleep = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

export class HelpdeskClient {
  constructor({
    baseUrl = process.env.HELPDESK_URL || "http://localhost:4010",
    token = process.env.HELPDESK_TOKEN || "",
  } = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.token = token;
  }

  // GET a path with optional query params; returns parsed JSON.
  async get(pathname, params = {}) {
    const url = new URL(this.baseUrl + pathname);

    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        url.searchParams.append(key, value);
      }
    }

    for (let attempt = 0; attempt < 6; attempt++) {
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(20_000),
      });

      if (response.ok) {
        return response.json();
      }

      const retryable =
        response.status >= 500 || response.status === 429;

      if (retryable && attempt < 5) {
        const retryAfter = Number(
          response.headers.get("Retry-After")
        );

        const delaySeconds =
          retryAfter > 0 ? retryAfter : 2 ** attempt;

        await response.arrayBuffer();
        await sleep(delaySeconds * 1000);
        continue;
      }

      const error = new Error(
        `Helpdesk API request failed: ${response.status} ${response.statusText}`
      );

      error.status = response.status;

      await response.arrayBuffer();
      throw error;
    }
  }
}