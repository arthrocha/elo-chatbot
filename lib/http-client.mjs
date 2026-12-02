import https from "node:https";
import http from "node:http";
import { readFileSync } from "node:fs";
export async function authRequest(
  action,
  values,
  base = process.env.APP_URL || "https://localhost:8443",
) {
  const url = new URL(`/api/auth/${action}`, base);
  const data = JSON.stringify(values);
  return new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).request(
      url,
      {
        method: "POST",
        ...(url.protocol === "https:"
          ? {
              ca: readFileSync(process.env.CHAT_CA || "./certs/ca.crt"),
              rejectUnauthorized: true,
            }
          : {}),
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(data),
        },
        timeout: 10000,
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("error", reject);
        response.on("end", () => {
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString());
            if (response.statusCode >= 400) throw new Error(body.error);
            const cookie = response.headers["set-cookie"]?.find((c) =>
              c.startsWith("elo_session="),
            );
            resolve({ ...body, token: cookie?.split(";")[0].slice(12) });
          } catch (err) {
            reject(err);
          }
        });
      },
    );
    request.on("error", reject);
    request.on("timeout", () => request.destroy(new Error("Timeout HTTP.")));
    request.end(data);
  });
}
