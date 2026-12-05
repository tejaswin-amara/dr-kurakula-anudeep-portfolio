// Vercel Function: the /admin page itself (vercel.json rewrites /admin to /api/admin/ui). A login form
// for a visitor, the editor for a signed-in session, a plain "not set up" page otherwise.
import { handleAdmin } from "../../server/admin/handler.ts";
import { jsonResponse } from "../../server/http.ts";

async function handler(request: Request): Promise<Response> {
  return (await handleAdmin(request, process.env)) ?? jsonResponse({ error: "Not found" }, 404);
}

export const GET = handler;
export const HEAD = handler;
export const POST = handler;
export const PUT = handler;
export const DELETE = handler;
