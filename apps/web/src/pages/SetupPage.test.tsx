// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SetupSnapshot } from "@codex-monitor/shared";
import { SetupPage } from "./SetupPage";

const setupSnapshot: SetupSnapshot = {
  config: {
    ready: true,
    missing: [],
    flags: {
      githubClientId: true,
      githubClientSecret: true,
      authSecret: true,
      codexMonitorSecret: true,
      githubAllowedUsers: true
    }
  },
  clients: [
    {
      id: "c1",
      label: "Office Mini",
      endpoint: "http://mini.local:3000",
      connectionStatus: "offline"
    },
    {
      id: "c2",
      label: "Studio Mini",
      endpoint: "http://studio.local:3000",
      connectionStatus: "connected"
    }
  ],
  watchedProjects: [],
  discoveredProjects: [
    {
      id: "p1",
      clientId: "c1",
      title: "codex-monitor",
      source: "discovered"
    }
  ],
  preferences: {
    density: "comfortable",
    showVcsContext: true,
    archivedFadeMs: 2200
  }
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SetupPage", () => {
  it("keeps watch controls usable while adding a client", async () => {
    let resolveCreate: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url === "/api/setup") {
          return Promise.resolve(jsonResponse(setupSnapshot));
        }
        if (url === "/api/clients" && method === "POST") {
          return new Promise<Response>((resolve) => {
            resolveCreate = resolve;
          });
        }
        return Promise.resolve(jsonResponse({ error: "not_found" }, 404));
      })
    );

    renderSetupPage();
    await screen.findByText("codex-monitor");

    fireEvent.click(screen.getByRole("checkbox", { name: /codex-monitor/i }));
    const saveWatches = screen.getByRole("button", { name: /save watches/i });
    expect((saveWatches as HTMLButtonElement).disabled).toBe(false);

    fireEvent.change(screen.getByLabelText("Client endpoint"), { target: { value: "new-mini.local:3000" } });
    fireEvent.click(screen.getByRole("button", { name: /add client/i }));

    expect((screen.getByRole("button", { name: /adding/i }) as HTMLButtonElement).disabled).toBe(true);
    expect((saveWatches as HTMLButtonElement).disabled).toBe(false);

    fireEvent.change(screen.getByLabelText("codex-monitor group label"), { target: { value: "Monitor Wall" } });
    expect((screen.getByLabelText("codex-monitor group label") as HTMLInputElement).value).toBe("Monitor Wall");

    resolveCreate(
      jsonResponse(
        {
          client: {
            id: "c3",
            label: "New Mini",
            endpoint: "http://new-mini.local:3000",
            connectionStatus: "offline"
          }
        },
        201
      )
    );
    await screen.findByText("Client added.");
  });

  it("limits pairing pending state to the selected client row", async () => {
    let resolvePair: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url === "/api/setup") {
          return Promise.resolve(jsonResponse(setupSnapshot));
        }
        if (url === "/api/clients/c1/pair" && method === "POST") {
          return new Promise<Response>((resolve) => {
            resolvePair = resolve;
          });
        }
        return Promise.resolve(jsonResponse({ error: "not_found" }, 404));
      })
    );

    renderSetupPage();
    await screen.findByLabelText("Office Mini pairing code");

    fireEvent.change(screen.getByLabelText("Office Mini pairing code"), { target: { value: "pair-one" } });
    fireEvent.change(screen.getByLabelText("Studio Mini pairing code"), { target: { value: "pair-two" } });
    fireEvent.click(screen.getAllByTitle("Pair client")[0]!);

    expect((screen.getAllByTitle("Pair client")[0] as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getAllByTitle("Pair client")[1] as HTMLButtonElement).disabled).toBe(false);

    resolvePair(jsonResponse({ paired: true, client: setupSnapshot.clients[0] }));
    await screen.findByText("Client paired.");
  });

  it("saves watched project drafts", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/setup") {
        return Promise.resolve(jsonResponse(setupSnapshot));
      }
      if (url === "/api/watches" && method === "PUT") {
        return Promise.resolve(jsonResponse({ watches: [{ id: "p1", clientId: "c1", title: "codex-monitor", groupTitle: "Monitor Wall" }] }));
      }
      return Promise.resolve(jsonResponse({ error: "not_found" }, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    renderSetupPage();
    await screen.findByLabelText("codex-monitor group label");

    fireEvent.click(screen.getByRole("checkbox", { name: /codex-monitor/i }));
    fireEvent.change(screen.getByLabelText("codex-monitor group label"), { target: { value: "Monitor Wall" } });
    fireEvent.click(screen.getByRole("button", { name: /save watches/i }));

    await screen.findByText("Watches saved.");
    const watchRequest = fetchMock.mock.calls.find(([url, init]) => String(url) === "/api/watches" && init?.method === "PUT");
    expect(JSON.parse(String(watchRequest?.[1]?.body))).toEqual({
      watches: [{ id: "p1", clientId: "c1", title: "codex-monitor", groupTitle: "Monitor Wall" }]
    });
  });

  it("saves display density changes", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/setup") {
        return Promise.resolve(jsonResponse(setupSnapshot));
      }
      if (url === "/api/preferences" && method === "PUT") {
        return Promise.resolve(jsonResponse({ preferences: { density: "compact", showVcsContext: true, archivedFadeMs: 2200 } }));
      }
      return Promise.resolve(jsonResponse({ error: "not_found" }, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    renderSetupPage();
    await screen.findByRole("button", { name: "compact" });

    fireEvent.click(screen.getByRole("button", { name: "compact" }));
    fireEvent.click(screen.getByRole("button", { name: /save display/i }));

    await screen.findByText("Display saved.");
    const preferenceRequest = fetchMock.mock.calls.find(([url, init]) => String(url) === "/api/preferences" && init?.method === "PUT");
    expect(JSON.parse(String(preferenceRequest?.[1]?.body))).toEqual({
      density: "compact",
      showVcsContext: true,
      archivedFadeMs: 2200
    });
  });
});

function renderSetupPage() {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <SetupPage />
    </SWRConfig>
  );
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" }
  });
}
