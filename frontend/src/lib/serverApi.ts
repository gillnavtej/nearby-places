/** Base URL for calls made by the Next.js server itself (auth proxy, server-rendered pages). */
export const SERVER_API = (
  process.env.API_URL_INTERNAL || `${(process.env.API_PROXY_TARGET || "http://localhost:8000").replace(/\/$/, "")}/api/v1`
).replace(/\/$/, "");
