export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { prisma } from '@/core/lib/prisma';
import { requirePermission } from '@/core/security/permission.guard';
import { getRequestIdentity } from '@/core/security/request-identity';
import { AuditService } from '@/features/finance/services/audit.service';
import { EVENT_STATUSES, EVENTS_VISIBILITY_KEY, getPublicEventStatuses } from '@/core/lib/event-visibility';

/**
 * Statuts d'événements visibles sur le site public.
 * GET : public (le site s'en sert pour ses filtres). PUT : admins ayant le droit events.update
 * (réglage dans l'admin, page « Agenda (Événements) »).
 */
export async function GET() {
  return NextResponse.json({ success: true, data: { statuses: await getPublicEventStatuses(), all: EVENT_STATUSES } });
}

export const PUT = requirePermission('events.update', async (req: Request) => {
  let body: any;
  try { body = await req.json(); } catch { body = null; }
  if (!body || !Array.isArray(body.statuses)) {
    return NextResponse.json({ success: false, message: 'Liste « statuses » requise' }, { status: 400 });
  }
  const unknown = body.statuses.filter((s: any) => !(EVENT_STATUSES as readonly string[]).includes(String(s)));
  if (unknown.length) {
    return NextResponse.json({ success: false, message: `Statut inconnu : ${unknown.join(', ')}` }, { status: 400 });
  }
  const statuses = EVENT_STATUSES.filter((s) => body.statuses.includes(s)); // ordre stable, sans doublon
  const before = await getPublicEventStatuses();
  const value = statuses.join(',');
  await prisma.settings.upsert({ where: { key: EVENTS_VISIBILITY_KEY }, update: { value }, create: { key: EVENTS_VISIBILITY_KEY, value } });

  await AuditService.log({
    actorId: getRequestIdentity(req).id || 'Admin',
    action: 'EVENTS_VISIBILITY_UPDATED',
    category: 'SYSTEM',
    severity: 'HIGH',
    entityType: 'Settings',
    entityId: EVENTS_VISIBILITY_KEY,
    metadata: { avant: before, apres: statuses },
  }).catch(() => null);

  return NextResponse.json({ success: true, data: { statuses } });
});
