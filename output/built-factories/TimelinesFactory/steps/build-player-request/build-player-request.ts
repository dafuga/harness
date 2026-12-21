export async function executeBuildPlayerRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const required = ["needs a timeline", "step", "time", "path"];
  if (required.some((key) => !Object.prototype.hasOwnProperty.call(input, key))) {
    throw Object.assign(new Error("Unable to build player request"), { code: "UNAVAILABLE" });
  }

  const needsTimeline = input["needs a timeline"];
  if (typeof needsTimeline !== "boolean") {
    throw Object.assign(new Error("Unable to build player request"), { code: "UNAVAILABLE" });
  }

  if (!needsTimeline) return { "typed server request": null };

  const step = input.step;
  const time = input.time;
  const path = input.path;
  if (typeof step !== "string" || typeof time !== "string" || typeof path !== "string") {
    throw Object.assign(new Error("Unable to build player request"), { code: "UNAVAILABLE" });
  }

  return {
    "typed server request": {
      step,
      time,
      path,
    },
  };
}