import { randomBytes } from "node:crypto";
import { HttpError, checkPassword, issueToken } from "@/lib/auth";
import { RuleError, join } from "@/lib/engine";
import { route } from "@/lib/http";
import { mutate, store } from "@/lib/store";

export const POST = route(async (req, body) => {
  const kind = body.admin === true ? "admin" : "game";
  const from = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const ok = checkPassword(kind, body.password);
  if ((await store().fail(from, !ok)) >= 30) throw new HttpError(429, "Too many wrong passwords. Wait five minutes.");
  if (!ok) throw new HttpError(403, "Wrong password.");
  if (kind === "admin") return { token: issueToken("admin") };
  if (typeof body.name !== "string") throw new RuleError("Enter your name.");
  const name = body.name;
  let id = `p${randomBytes(6).toString("hex")}`;
  await mutate((g) => {
    id = join(g, id, name).id;
  });
  return { token: issueToken(id) };
});
