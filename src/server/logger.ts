const REDACTED_KEYS = ["password", "token", "secret", "authorization", "card", "cvv"];

function sanitize(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(sanitize);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const lower = k.toLowerCase();
    if (REDACTED_KEYS.some((rk) => lower.includes(rk))) {
      out[k] = "[REDACTED]";
    } else {
      out[k] = sanitize(v);
    }
  }
  return out;
}

export function logEvent(
  level: "info" | "warn" | "error",
  message: string,
  context: Record<string, unknown> = {}
) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    service: "tripsphere-api",
    message,
    ...(sanitize(context) as Record<string, unknown>),
  };
  if (level === "error") {
    console.error(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}
