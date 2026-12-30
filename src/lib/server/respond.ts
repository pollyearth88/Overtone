import { NextResponse, type NextRequest } from 'next/server';

import { createAdminClient, type AdminClient } from './admin';

interface Result {
  status: number;
  body: unknown;
}

/**
 * What every route that writes with the service-role key does around its own
 * work: stop if there is no key, read the JSON, and turn a crash into a plain
 * 500 that says nothing about what went wrong.
 */
export async function withAdmin(
  request: NextRequest,
  label: string,
  work: (admin: AdminClient, body: unknown) => Promise<Result>,
): Promise<NextResponse> {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ code: 'unavailable' }, { status: 503 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ code: 'invalid' }, { status: 400 });
  }

  try {
    const result = await work(admin, body);
    return NextResponse.json(result.body, { status: result.status });
  } catch (cause) {
    console.error(`[${label}] failed`, cause);
    return NextResponse.json({ code: 'unavailable' }, { status: 500 });
  }
}
