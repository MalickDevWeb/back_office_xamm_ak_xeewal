export const runtime = 'nodejs';
import { allowedStatusesFor } from '@/core/lib/public-visibility';
export const dynamic = 'force-dynamic';
import { validateInput, validationErrorResponse, PoleSchema } from '../../../../core/lib/validation';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../core/lib/prisma';
import { requirePermission } from '../../../../core/security/permission.guard';

// Lecture publique : contenu affiché sur le site (les écritures restent réservées aux admins)
export const GET = async (req: Request) => {
  try {
    // Site public : seuls les statuts choisis par l'admin (par défaut : Publié) ; l'admin voit tout
    const allowed = await allowedStatusesFor(req, 'poles');
    const poles = await prisma.pole.findMany({
      where: allowed ? { statut: { in: allowed } } : undefined,
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json({ success: true, data: poles, total: poles.length });
  } catch (error) {
    console.error('GET /poles error:', error);
    return NextResponse.json({ success: false, message: "Erreur base de données", error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
};

export const POST = requirePermission('poles.create', async (req: Request) => {
  try {
    const data = await req.json();
    const validation = validateInput(PoleSchema, data);
    if (!validation.success) {
      return validationErrorResponse(validation.error);
    }
    const newPole = await prisma.pole.create({ data });
    return NextResponse.json({ success: true, data: newPole }, { status: 201 });
  } catch (error: any) {
    console.error('POST /poles error:', error);
    return NextResponse.json({ success: false, message: "Erreur lors de la création", error: error.message }, { status: 500 });
  }
});
