export async function executeFormatSummaryTiles(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const err = (code: string, message: string): Error => {
    const e = new Error(message) as Error & { code: string };
    e.code = code;
    return e;
  };

  const overviewRaw = input["overview-counts"];
  const chipsRaw = input["status-chips"];

  if (overviewRaw === null || overviewRaw === undefined || typeof overviewRaw !== "object" || Array.isArray(overviewRaw)) {
    throw err("EMPTY_OVERVIEW", "overview-counts is missing or empty");
  }
  const overview = overviewRaw as Record<string, unknown>;
  const countKeys = ["needsYou", "activeTasks", "reminders", "projects", "agents"];
  const hasCount = countKeys.some((k) => typeof overview[k] === "number" && Number.isFinite(overview[k] as number));
  if (!hasCount || Object.keys(overview).length === 0) {
    throw err("EMPTY_OVERVIEW", "overview-counts is missing or empty");
  }

  if (!Array.isArray(chipsRaw)) {
    throw err("OFFLINE", "status-chips is missing; connection status unavailable");
  }
  const chips = chipsRaw as Array<Record<string, unknown>>;
  const connection = chips.find((c) => c && typeof c === "object" && c.id === "connection");
  const connectionState = connection ? String(connection.state ?? "").toLowerCase() : "";
  if (connectionState === "disconnected" || connectionState === "offline" || connectionState === "unavailable") {
    throw err("OFFLINE", "connection is offline");
  }
  if (input["offline"] === true) {
    throw err("OFFLINE", "offline");
  }

  const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const chipById = (id: string) => chips.find((c) => c && typeof c === "object" && c.id === id);

  type TileDef = {
    id: string;
    count: number;
    fallbackLabel: string;
    href: string;
    actionLabel: string;
    defaultTone: string;
  };

  const defs: TileDef[] = [
    { id: "needs-you", count: num(overview["needsYou"]), fallbackLabel: "need you", href: "/needs-you", actionLabel: "Review now", defaultTone: "attention" },
    { id: "active-tasks", count: num(overview["activeTasks"]), fallbackLabel: "active tasks", href: "/tasks", actionLabel: "View tasks", defaultTone: "quiet" },
    { id: "reminders", count: num(overview["reminders"]), fallbackLabel: "reminders", href: "/reminders", actionLabel: "View reminders", defaultTone: "quiet" },
    { id: "projects", count: num(overview["projects"]), fallbackLabel: "projects", href: "/projects", actionLabel: "View projects", defaultTone: "quiet" },
    { id: "agents", count: num(overview["agents"]), fallbackLabel: "agents", href: "/agents", actionLabel: "View agents", defaultTone: "quiet" },
  ];

  const tiles = defs.map((d) => {
    const chip = chipById(d.id);
    const chipCount = chip && typeof chip["count"] === "number" ? (chip["count"] as number) : d.count;
    const count = d.id === "needs-you" || d.id === "reminders" || d.id === "active-tasks" ? chipCount : d.count;
    const label = chip && typeof chip["label"] === "string" && chip["label"] ? String(chip["label"]) : `${count} ${d.fallbackLabel}`;
    let tone = chip && typeof chip["tone"] === "string" ? String(chip["tone"]) : d.defaultTone;
    if (d.id === "needs-you" && count === 0) tone = "quiet";
    const state = chip && typeof chip["state"] === "string" ? String(chip["state"]) : count > 0 ? "active" : "none";
    return {
      id: d.id,
      label,
      title: label,
      count,
      value: count,
      tone,
      state,
      href: d.href,
      destination: d.href,
      link: d.href,
      primaryAction: { label: d.actionLabel, href: d.href, destination: d.href },
      primaryActionLabel: d.actionLabel,
      primaryActionHref: d.href,
      breakpoints: ["desktop", "tablet", "phone"],
    };
  });

  return { "summary-tiles": tiles };
}
