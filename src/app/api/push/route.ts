import { NextResponse } from "next/server";
import { z } from "zod";
import { getViewer } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { removeSubscription, saveSubscription } from "@/lib/push";

const sub = z.object({ endpoint: z.string().url().max(1000).startsWith("https://"), keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }) });

export async function POST(req: Request) {
  const v = await getViewer();
  if (!v) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  if (!env.push.configured) return NextResponse.json({ error: "Push notifications are not configured" }, { status: 503 });
  const parsed = sub.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid subscription" }, { status: 400 });
  await saveSubscription(v.userId, parsed.data);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const v = await getViewer();
  if (!v) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  if (body?.endpoint) await removeSubscription(v.userId, body.endpoint);
  return NextResponse.json({ ok: true });
}
