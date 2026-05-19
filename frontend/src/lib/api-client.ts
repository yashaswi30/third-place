/**
 * Configured Ky HTTP client instance.
 *
 * All API calls route through this single instance so the base URL,
 * timeout, retry policy, and error handling are centralised.
 *
 * The base URL is read from VITE_API_URL (set via .env files):
 *   - Development: http://localhost:8000
 *   - Production:  API Gateway endpoint
 */

import ky, { type HTTPError } from "ky";

export class ApiError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, body: string) {
    super(`API ${status}: ${body}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

export const apiClient = ky.create({
  prefix: import.meta.env.VITE_API_URL as string,
  timeout: 10_000,
  retry: {
    limit: 2,
    methods: ["get"],
    statusCodes: [408, 429, 500, 502, 503, 504],
  },
  hooks: {
    beforeError: [
      async (state) => {
        const httpError = state.error as HTTPError;
        if (httpError.response) {
          let body = "";
          try {
            body = await httpError.response.clone().text();
          } catch {
            try {
              body = await httpError.response.text();
            } catch {
              body = "";
            }
          }
          if (!body.trim()) {
            body = JSON.stringify({
              message: `Request failed (${httpError.response.status}).`,
            });
          }
          return new ApiError(httpError.response.status, body);
        }
        return state.error;
      },
    ],
  },
});
