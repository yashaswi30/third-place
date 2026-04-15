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

import ky from "ky";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: string,
  ) {
    super(`API ${status}: ${body}`);
    this.name = "ApiError";
  }
}

export const apiClient = ky.create({
  prefixUrl: import.meta.env.VITE_API_URL as string,
  timeout: 10_000,
  retry: {
    limit: 2,
    methods: ["get"],
    statusCodes: [408, 429, 500, 502, 503, 504],
  },
  hooks: {
    beforeError: [
      async (error) => {
        const { response } = error;
        if (response) {
          const body = await response.text();
          return new ApiError(response.status, body) as unknown as typeof error;
        }
        return error;
      },
    ],
  },
});
