import { HttpError } from "./auth";
import { RuleError } from "./engine";

export const route = (handler: (req: Request, body: Record<string, unknown>) => Promise<unknown>) => async (req: Request) => {
  try {
    const body = await req.json().catch(() => ({}));
    return Response.json(await handler(req, body && typeof body === "object" ? body : {}), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof RuleError) return Response.json({ error: e.message }, { status: 422 });
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
    console.error(e);
    return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
};
