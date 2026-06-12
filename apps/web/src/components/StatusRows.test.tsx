// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { MonitorTile } from "@codex-monitor/shared";
import { StatusRows, type ProjectTileGroup } from "./StatusRows";

const tile: MonitorTile = {
  threadId: "t1",
  clientId: "c1",
  projectId: "p1",
  status: "waiting",
  title: "Review proposed plan",
  clientLabel: "Office Mini",
  projectTitle: "Core",
  archived: false,
  fadingOut: false
};

const groups: ProjectTileGroup[] = [
  {
    key: "c1:p1",
    clientLabel: "Office Mini",
    projectTitle: "Core",
    tiles: [tile]
  }
];

describe("StatusRows", () => {
  it("renders project-grouped rows", () => {
    render(<StatusRows groups={groups} />);

    expect(screen.getByText("Core")).toBeTruthy();
    expect(screen.getByText("Office Mini")).toBeTruthy();
    expect(screen.getByText("Waiting")).toBeTruthy();
    expect(screen.getByText("Review proposed plan")).toBeTruthy();
  });

  it("hides missing branch and PR metadata", () => {
    render(<StatusRows groups={groups} />);

    expect(screen.queryByText("#")).toBeNull();
    expect(screen.queryByText("open")).toBeNull();
  });
});
