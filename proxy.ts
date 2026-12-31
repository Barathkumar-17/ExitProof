import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";

const clerk = clerkMiddleware();

// Attaches the Clerk session. Access is checked in every page and API route, not here.
export default function proxy(request: NextRequest, event: NextFetchEvent) {
  return process.env.AUTH_MODE === "clerk" ? clerk(request, event) : NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico)).*)", "/(api)(.*)"],
};
