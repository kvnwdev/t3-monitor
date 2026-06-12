import { MonitorPage } from "./pages/MonitorPage";
import { SetupPage } from "./pages/SetupPage";

export function App() {
  const route = window.location.pathname === "/setup" ? "setup" : "monitor";
  return route === "setup" ? <SetupPage /> : <MonitorPage />;
}
