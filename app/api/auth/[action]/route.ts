import { handleAuth } from "@/lib/http-auth.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = handleAuth;
export const POST = handleAuth;
