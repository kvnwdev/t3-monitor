import type { T3Endpoint } from "./types";

export function normalizeT3Endpoint(endpoint: string): T3Endpoint {
  const trimmed = endpoint.trim();
  if (!trimmed) {
    throw new Error("t3 endpoint is required");
  }

  const withProtocol = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const url = new URL(withProtocol);
  if (url.pathname === "/pair" || url.pathname.endsWith("/pair/")) {
    url.pathname = url.pathname.replace(/\/pair\/?$/, "");
  }
  url.pathname = url.pathname.replace(/\/+$/, "");
  url.search = "";
  url.hash = "";

  const websocketUrl = new URL(url.toString());
  websocketUrl.protocol = websocketUrl.protocol === "https:" ? "wss:" : "ws:";
  websocketUrl.pathname = `${url.pathname}/ws`.replace(/\/{2,}/g, "/");

  return {
    baseUrl: url.toString().replace(/\/$/, ""),
    websocketUrl: websocketUrl.toString()
  };
}

export function extractT3PairingToken(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    return "";
  }

  try {
    const url = new URL(/^[a-z]+:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`);
    const hashParams = new URLSearchParams(url.hash.replace(/^#/, ""));
    const token = hashParams.get("token");
    if (token?.trim()) {
      return token.trim();
    }
  } catch {
    // Not a URL; use the raw value below.
  }

  return trimmed;
}
