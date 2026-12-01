import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getViewer, type Viewer } from "@/lib/viewer";
import { authSettings, deviceGate, getDevice, readDeviceKey } from "@/lib/device";

/**
 * Who is downloading a file: a signed-in, active person on a device that is not locked or removed.
 * Pages get these checks from the app frame; download links do not pass through it, so they check here.
 */
export async function downloadViewer(): Promise<Viewer | NextResponse> {
  const viewer = await getViewer();
  if (!viewer?.active) return new NextResponse("Not allowed", { status: 403 });
  const gate = deviceGate(await getDevice(readDeviceKey(await cookies()), viewer.id), await authSettings());
  if (gate !== "ok") return new NextResponse("Open Office Hub and unlock it first, then download again.", { status: 403 });
  return viewer;
}

/** Every row of a query, 1,000 at a time (one request never returns more than 1,000). Give the query a fixed order. */
export async function allRows<T>(query: { range(from: number, to: number): PromiseLike<{ data: T[] | null; error: { message: string } | null }> }): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query.range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}
