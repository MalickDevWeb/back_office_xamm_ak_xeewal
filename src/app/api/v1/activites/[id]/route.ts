export const runtime = 'nodejs';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../../core/lib/prisma';
import { requirePermission } from '../../../../../core/security/permission.guard';
import { validateInput, validationErrorResponse, ActiviteSchema } from '@/core/lib/validation';
import { isRealDate, invalidDateMessage } from '@/core/lib/strict-date';

export const PUT = requirePermission('activities.update', async (req: Request, { params }: { params: { id: string } }) => {
  try {
    const body = await req.json();
    // Champs modifiables uniquement (id, createdAt… ignorés)
    const data: Record<string, unknown> = {};
    for (const key of ['titre', 'description', 'categorie', 'date', 'typeMedia', 'mediaCount', 'statut', 'mediaUrl']) {
      if (body[key] !== undefined) data[key] = body[key];
    }
    const validation = validateInput(ActiviteSchema.partial(), data);
    if (!validation.success) return validationErrorResponse(validation.error);
    if (data.date !== undefined && data.date !== null && !isRealDate(data.date)) {
      return NextResponse.json({ success: false, message: invalidDateMessage(data.date) }, { status: 400 });
    }
    const updated = await (prisma.activite as any).update({ where: { id: params.id }, data });
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    if (error?.code === 'P2025') return NextResponse.json({ success: false, message: 'Activité introuvable' }, { status: 404 });
    return NextResponse.json({ success: false, message: "Erreur lors de la mise à jour" }, { status: 500 });
  }
});

export const DELETE = requirePermission('activities.delete', async (req: Request, { params }: { params: { id: string } }) => {
  try {
    await (prisma.activite as any).delete({
      where: { id: params.id }
    });
    return NextResponse.json({ success: true, message: "Supprimé avec succès" });
  } catch (error: any) {
    if (error.code === 'P2025') {
      return NextResponse.json({ success: true, message: "Activité déjà supprimée" });
    }
    return NextResponse.json({ success: false, message: "Erreur lors de la suppression" }, { status: 500 });
  }
});
