export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { prisma } from '@/core/lib/prisma';
import { getRequestIdentity } from '@/core/security/request-identity';
import { RbacService } from '@/core/security/rbac.service';
import { AuditService } from '@/features/finance/services/audit.service';
import { VISIBILITY_MODULES, getPublicStatuses, isVisibilityModule, type VisibilityModule } from '@/core/lib/public-visibility';

/**
 * Statuts visibles sur le site public, module par module (activites, poles, sondages, evenements).
 * GET : public (le site s'en sert). PUT : admin ayant le droit de modifier ce module.
 */
export async function GET(_req: Request, { params }: { params: { module: string } }) {
  if (!isVisibilityModule(params.module)) {
    return NextResponse.json({ success: false, message: 'Module inconnu' }, { status: 404 });
  }
  const mod: VisibilityModule = VISIBILITY_MODULES[params.module];
  return NextResponse.json({
    success: true,
    data: { statuses: await getPublicStatuses(params.module), all: mod.statuses, defaults: mod.defaults },
  });
}

export async function PUT(req: Request, { params }: { params: { module: string } }) {
  if (!isVisibilityModule(params.module)) {
    return NextResponse.json({ success: false, message: 'Module inconnu' }, { status: 404 });
  }
  const moduleId = params.module;
  const mod: VisibilityModule = VISIBILITY_MODULES[moduleId];

  const me = getRequestIdentity(req);
  if (!me.id) return NextResponse.json({ success: false, message: 'Non authentifié' }, { status: 401 });
  if (!me.isAdmin || !(await RbacService.can(me.id, mod.permission))) {
    return NextResponse.json({ success: false, message: `Accès refusé. Permission '${mod.permission}' requise.` }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.statuses)) {
    return NextResponse.json({ success: false, message: 'Liste « statuses » requise' }, { status: 400 });
  }
  const unknown = body.statuses.filter((s: any) => !mod.statuses.includes(String(s)));
  if (unknown.length) {
    return NextResponse.json({ success: false, message: `Statut inconnu : ${unknown.join(', ')}` }, { status: 400 });
  }

  const statuses = mod.statuses.filter((s) => body.statuses.includes(s)); // ordre stable, sans doublon
  const before = await getPublicStatuses(moduleId);
  const value = statuses.join(',');
  await prisma.settings.upsert({ where: { key: mod.key }, update: { value }, create: { key: mod.key, value } });

  await AuditService.log({
    actorId: me.id,
    action: 'PUBLIC_VISIBILITY_UPDATED',
    category: 'SYSTEM',
    severity: 'HIGH',
    entityType: 'Settings',
    entityId: mod.key,
    metadata: { module: moduleId, avant: before, apres: statuses },
  }).catch(() => null);

  return NextResponse.json({ success: true, data: { statuses } });
}
