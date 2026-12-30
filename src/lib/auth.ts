import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function passwords() {
  const { GAME_PASSWORD: game, ADMIN_PASSWORD: admin } = process.env;
  if (!game || !admin) throw new HttpError(503, "Set GAME_PASSWORD and ADMIN_PASSWORD on the server.");
  return { game, admin };
}

const digest = (s: string) => createHash("sha256").update(s).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

export const checkPassword = (kind: "game" | "admin", given: unknown) => typeof given === "string" && same(given, passwords()[kind]);

/** Signed with both passwords, so changing either one logs everyone out. */
function sign(subject: string) {
  const { game, admin } = passwords();
  return createHmac("sha256", digest(JSON.stringify([game, admin]))).update(subject).digest("base64url");
}
export const issueToken = (subject: string) => `${subject}.${sign(subject)}`;

export function subjectOf(req: Request) {
  const [subject, signature] = (req.headers.get("authorization") ?? "").replace("Bearer ", "").split(".");
  if (!subject || !signature || !same(signature, sign(subject))) throw new HttpError(401, "Sign in again.");
  return subject;
}
