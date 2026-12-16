import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
const base = process.env.API_URL ?? "http://127.0.0.1:8000/api/v1";
async function handle(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const segments = (await context.params).path;
  if (segments.some((p) => !p || p === "." || p === ".." || /[\/?#]/.test(p)))
    return NextResponse.json(
      { error: { message: "Invalid path" } },
      { status: 400 },
    );
  if (
    !["GET", "HEAD"].includes(req.method) &&
    req.headers.get("origin") !==
      (process.env.AUTH_ORIGIN ?? req.nextUrl.origin)
  )
    return NextResponse.json(
      { error: { message: "Invalid request origin" } },
      { status: 403 },
    );
  const jar = await cookies();
  const token = jar.get("books_session")?.value;
  const headers: Record<string, string> = { Accept: "application/json" };
  const guest = jar.get("books_guest_cart")?.value;
  if (guest) headers["X-Guest-Cart"] = guest;
  if (token) headers.Authorization = "Bearer " + token;
  headers.Origin = process.env.AUTH_ORIGIN ?? "http://localhost:3000";
  const upstreamCookies = new Map(jar.getAll().map((c) => [c.name, c.value]));
  function acceptCookies(upstream: Response) {
    for (const raw of upstream.headers.getSetCookie()) {
      const pair = raw.split(";", 1)[0];
      const split = pair.indexOf("=");
      if (split < 1) continue;
      const name = pair.slice(0, split);
      const value = decodeURIComponent(pair.slice(split + 1));
      upstreamCookies.set(name, value);
      jar.set(name, value, {
        httpOnly: name !== "XSRF-TOKEN",
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/",
        maxAge: 7200,
      });
    }
  }
  function cookieHeader() {
    return [...upstreamCookies]
      .map(([k, v]) => k + "=" + encodeURIComponent(v))
      .join("; ");
  }
  for (const key of ["content-type", "idempotency-key", "x-seller-id"]) {
    const value = req.headers.get(key);
    if (value) headers[key] = value;
  }
  let body = ["GET", "HEAD"].includes(req.method)
    ? undefined
    : await req.arrayBuffer();
  if (["auth/login", "auth/register"].includes(segments.join("/")) && body) {
    try {
      const input = JSON.parse(new TextDecoder().decode(body));
      input.channel = "spa";
      body = new TextEncoder().encode(JSON.stringify(input)).buffer;
    } catch {
      return NextResponse.json(
        { error: { message: "Invalid JSON" } },
        { status: 422 },
      );
    }
    delete headers.Authorization;
  }
  let response: Response;
  try {
    if (
      !["GET", "HEAD"].includes(req.method) &&
      !upstreamCookies.has("XSRF-TOKEN")
    ) {
      const csrf = await fetch(
        base.replace(/\/api\/v1\/?$/, "") + "/sanctum/csrf-cookie",
        {
          headers: {
            Origin: headers.Origin,
            Cookie: cookieHeader(),
            Accept: "application/json",
          },
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!csrf.ok) throw new Error("Unable to initialize CSRF session");
      acceptCookies(csrf);
    }
    headers.Cookie = cookieHeader();
    const xsrf = upstreamCookies.get("XSRF-TOKEN");
    if (xsrf) headers["X-XSRF-TOKEN"] = decodeURIComponent(xsrf);
    response = await fetch(
      base +
        "/" +
        segments.map(encodeURIComponent).join("/") +
        req.nextUrl.search,
      {
        method: req.method,
        headers,
        body,
        cache: "no-store",
        signal: AbortSignal.timeout(30000),
      },
    );
  } catch {
    return NextResponse.json(
      { error: { message: "The service is unavailable. Please try again." } },
      { status: 503 },
    );
  }
  acceptCookies(response);
  if (
    response.ok &&
    ["auth/login", "auth/register"].includes(segments.join("/"))
  )
    jar.delete("books_session");
  if (
    segments[0] === "downloads" ||
    !response.headers.get("content-type")?.includes("application/json")
  )
    return new NextResponse(response.body, {
      status: response.status,
      headers: {
        "Content-Type":
          response.headers.get("content-type") ?? "application/octet-stream",
        "Content-Disposition":
          response.headers.get("content-disposition") ?? "attachment",
        "Cache-Control": "private, no-store",
      },
    });
  const data = await response.json().catch(() => null);
  if (!data || typeof data !== "object")
    return NextResponse.json(
      {
        error: {
          code: "UPSTREAM_UNAVAILABLE",
          message: "The API returned an unreadable response.",
        },
      },
      { status: 502, headers: { "Cache-Control": "private, no-store" } },
    );
  if (data.guest_token) {
    jar.set("books_guest_cart", data.guest_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 604800,
    });
    delete data.guest_token;
  }
  if (segments.join("/") === "cart/merge" && response.ok)
    jar.delete("books_guest_cart");
  if (data.data?.token) {
    jar.set("books_session", data.data.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 43200,
    });
    delete data.data.token;
  }
  if (
    (segments.join("/") === "auth/logout" && response.ok) ||
    response.status === 401
  )
    jar.delete("books_session");
  return NextResponse.json(data, {
    status: response.status,
    headers: {
      "Cache-Control": "private, no-store",
      ...(response.headers.get("X-Price-Version")
        ? { "X-Price-Version": response.headers.get("X-Price-Version")! }
        : {}),
    },
  });
}
export {
  handle as GET,
  handle as POST,
  handle as PATCH,
  handle as PUT,
  handle as DELETE,
};
