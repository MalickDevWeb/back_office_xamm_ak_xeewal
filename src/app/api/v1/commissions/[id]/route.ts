export const runtime = 'nodejs';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../../core/lib/prisma';
import { withAuth } from '../../../../../core/middlewares/authGuard';
import { requireAnyPermission } from '@/core/security/require-any-permission';

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const denied = await requireAnyPermission(req, ['commissions.update']);
  if (denied) return denied;
  // Optionnel: Vous pouvez décommenter withAuth pour protéger explicitement au niveau Node 
  // (le middleware Edge s'en charge déjà, mais au cas où).
  try {
    const data = await req.json();
    const updated = await (prisma.commission as any).update({
      where: { id: params.id },
      data
    });
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return NextResponse.json({ success: false, message: "Erreur lors de la mise à jour" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const denied = await requireAnyPermission(req, ['commissions.delete']);
  if (denied) return denied;
  try {
    await (prisma.commission as any).delete({
      where: { id: params.id }
    });
    return NextResponse.json({ success: true, message: "Supprimé avec succès" });
  } catch (error) {
    return NextResponse.json({ success: false, message: "Erreur lors de la suppression" }, { status: 500 });
  }
}
