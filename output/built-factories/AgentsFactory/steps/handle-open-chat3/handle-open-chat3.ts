export async function executeHandleOpenChat3(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const malformed = (): Error => {
    const error = new Error("MALFORMED_REQUEST: openChat3 is required") as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    return error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) throw malformed();
  const openChat3 = input.openChat3;
  if (openChat3 === undefined || openChat3 === null || openChat3 === "") throw malformed();
  if (typeof openChat3 === "string") {
    if (openChat3.trim() === "") throw malformed();
    return {
      openChat3Request: {
        method: "POST",
        path: "/api/hub-home/chat",
        url: "/api/hub-home/chat",
        body: openChat3,
      },
    };
  }
  if (typeof openChat3 !== "object" || Array.isArray(openChat3)) throw malformed();
  const source = openChat3 as Record<string, unknown>;
  if (Object.keys(source).length === 0) throw malformed();
  if (
    !("body" in source) &&
    Object.keys(source).every((key) => key === "url" || key === "path" || key === "method")
  ) {
    throw malformed();
  }
  const path =
    typeof source.path === "string" && source.path.trim() !== ""
      ? source.path
      : typeof source.url === "string" && source.url.trim() !== ""
        ? source.url
        : "/api/hub-home/chat";
  const method =
    typeof source.method === "string" && source.method.trim() !== ""
      ? source.method.toUpperCase()
      : "POST";
  const body = "body" in source ? source.body : source;
  if (body === undefined || body === null || body === "") throw malformed();
  return { openChat3Request: { method, path, url: path, body } };
}
