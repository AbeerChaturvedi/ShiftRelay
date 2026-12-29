import { timingSafeEqual } from "node:crypto";

export function parseAccounts(raw) {
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    throw Error("Invalid SHIFT_ACCOUNTS JSON");
  }
}

// A single-process, loopback-only installation. Never log Authorization or bodies.
export function access({ accounts, limit = 600, log } = {}) {
  if (
    accounts !== undefined &&
    (!accounts ||
      Array.isArray(accounts) ||
      typeof accounts !== "object" ||
      !Object.keys(accounts).length ||
      Object.entries(accounts).some(
        ([name, a]) =>
          !/^[A-Za-z0-9_-]{1,32}$/.test(name) ||
          !["viewer", "operator", "lead"].includes(a?.role) ||
          typeof a.secret !== "string" ||
          a.secret.length < 24,
      ))
  ) {
    throw Error("Invalid SHIFT_ACCOUNTS configuration");
  }
  let until = 0,
    count = 0;
  return (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const start = Date.now();
    if (log)
      res.once("finish", () =>
        log({
          method: req.method,
          status: res.statusCode,
          route: req.route?.path ?? "api",
          ms: Date.now() - start,
        }),
      );
    if (start >= until) {
      until = start + 60000;
      count = 0;
    }
    if (++count > limit)
      return res
        .set("Retry-After", String(Math.ceil((until - start) / 1000)))
        .status(429)
        .json({ error: "Board busy. Retry later." });
    if (accounts) {
      const token = /^Basic ([a-zA-Z0-9+/]+=*)$/i.exec(
        req.get("Authorization") || "",
      );
      const pair = Buffer.from(token?.[1] || "", "base64").toString();
      const i = pair.indexOf(":");
      const name = pair.slice(0, i);
      const account = i > 0 && Object.hasOwn(accounts, name) && accounts[name];
      const input = Buffer.from(pair.slice(i + 1));
      const expected = Buffer.from(account?.secret || "");
      if (
        !account ||
        input.length !== expected.length ||
        !timingSafeEqual(input, expected)
      )
        return res
          .set("WWW-Authenticate", 'Basic realm="ShiftRelay"')
          .status(401)
          .json({ error: "Sign in required." });
      req.actor = { name, role: account.role };
      if (req.method !== "GET" && account.role === "viewer")
        return res.status(403).json({ error: "Read-only account." });
    }
    next();
  };
}
