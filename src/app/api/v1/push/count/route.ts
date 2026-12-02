export const runtime = 'nodejs';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../../core/lib/prisma';
import { requireAnyPermission } from '@/core/security/require-any-permission';

export async function GET(req: Request) {
  const denied = await requireAnyPermission(req, ['notifications.create', 'events.create', 'events.update', 'activities.create', 'activities.update', 'content.update']);
  if (denied) return denied;
  try {
    const count = await (prisma.pushSubscription as any).count();
    return NextResponse.json({ success: true, count });
  } catch (error) {
    return NextResponse.json({ success: false, count: 0 }, { status: 500 });
  }
}
