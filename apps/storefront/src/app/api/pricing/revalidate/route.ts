import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
export async function POST(request: NextRequest) {
  const secret = process.env.PRICING_REVALIDATION_TOKEN;
  const header = request.headers.get("authorization") ?? "";
  const expected = secret ? "Bearer " + secret : "";
  if (
    !secret ||
    Buffer.byteLength(header) !== Buffer.byteLength(expected) ||
    !timingSafeEqual(Buffer.from(header), Buffer.from(expected))
  )
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.version !== "number")
    return NextResponse.json(
      { error: "Invalid pricing event" },
      { status: 422 },
    );
  revalidatePath("/books", "layout");
  revalidatePath("/search");
  revalidatePath("/");
  return NextResponse.json({
    data: { revalidated: true, version: body.version },
  });
}
