export const runtime = 'nodejs';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../core/lib/prisma';
import { normalizeSondageStatut } from '@/core/lib/public-visibility';

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { optionId } = await req.json();

    if (!optionId) {
      return NextResponse.json({ success: false, message: 'Option manquante' }, { status: 400 });
    }

    // Le choix doit appartenir à CE sondage, et le sondage doit être ouvert et visible
    const sondage = await prisma.sondage.findUnique({ where: { id: params.id }, select: { statut: true } });
    if (!sondage) return NextResponse.json({ success: false, message: 'Sondage introuvable' }, { status: 404 });
    if (normalizeSondageStatut(sondage.statut) !== 'ACTIF') {
      return NextResponse.json({ success: false, message: 'Ce sondage est clos : les votes sont fermés.' }, { status: 409 });
    }
    const option = await prisma.sondageOption.findFirst({ where: { id: String(optionId), sondageId: params.id }, select: { id: true } });
    if (!option) return NextResponse.json({ success: false, message: 'Ce choix ne fait pas partie de ce sondage' }, { status: 400 });

    // Update the option votes
    await prisma.sondageOption.update({
      where: { id: optionId },
      data: { votes: { increment: 1 } }
    });

    // Update the total participants of the sondage
    const updatedSondage = await prisma.sondage.update({
      where: { id: params.id },
      data: { participants: { increment: 1 } },
      include: { options: true }
    });

    return NextResponse.json({ success: true, data: updatedSondage });
  } catch (error) {
    console.error('POST /sondages/[id]/vote error:', error);
    return NextResponse.json({ success: false, message: 'Erreur lors du vote' }, { status: 500 });
  }
}
