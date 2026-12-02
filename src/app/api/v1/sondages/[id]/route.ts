export const runtime = 'nodejs';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../../core/lib/prisma';
import { requirePermission } from '../../../../../core/security/permission.guard';
import { normalizeSondageStatut } from '@/core/lib/public-visibility';

export const PUT = requirePermission('sondages.update', async (req: Request, { params }: { params: { id: string } }) => {
  try {
    const body = await req.json().catch(() => ({}));
    // Seuls ces champs sont modifiables (avant : tout le corps de la requête allait en base,
    // ex. le nombre de participants pouvait être réécrit)
    const data: Record<string, any> = {};
    if (typeof body.question === 'string') {
      const q = body.question.trim();
      if (!q || q.length > 500) return NextResponse.json({ success: false, message: 'Question invalide (1 à 500 caractères)' }, { status: 400 });
      data.question = q;
    }
    if (body.imageUrl === null || typeof body.imageUrl === 'string') data.imageUrl = body.imageUrl || null;
    if (body.statut !== undefined) {
      const statut = normalizeSondageStatut(body.statut); // « CLOTURE » (bouton Clôturer) → CLOS
      if (!['ACTIF', 'CLOS'].includes(statut)) {
        return NextResponse.json({ success: false, message: 'Statut invalide (ACTIF ou CLOS)' }, { status: 400 });
      }
      data.statut = statut;
    }
    if (!Object.keys(data).length) {
      return NextResponse.json({ success: false, message: 'Aucune modification' }, { status: 400 });
    }
    const updated = await prisma.sondage.update({ where: { id: params.id }, data, include: { options: true } });
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return NextResponse.json({ success: false, message: "Erreur lors de la mise à jour" }, { status: 500 });
  }
});

export const DELETE = requirePermission('sondages.delete', async (req: Request, { params }: { params: { id: string } }) => {
  try {
    await (prisma.sondage as any).delete({
      where: { id: params.id }
    });
    return NextResponse.json({ success: true, message: "Supprimé avec succès" });
  } catch (error) {
    return NextResponse.json({ success: false, message: "Erreur lors de la suppression" }, { status: 500 });
  }
});

