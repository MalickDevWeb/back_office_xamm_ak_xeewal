export const runtime = 'nodejs';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../../core/lib/prisma';
import { withAuth } from '../../../../../core/middlewares/authGuard';
import { requirePermission } from '../../../../../core/security/permission.guard';
import { getRequestIdentity } from '@/core/security/request-identity';

// Fiche complète : réservée aux admins ayant la permission members.read
const getFullAdherent = requirePermission('members.read', async (req: Request, { params }: { params: { id: string } }) => {
  try {
    const adherent = await (prisma.adherent as any).findUnique({
      where: { id: params.id }
    });
    if (!adherent) {
      return NextResponse.json({ success: false, message: "Non trouvé" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: adherent });
  } catch (error) {
    return NextResponse.json({ success: false, message: "Erreur serveur" }, { status: 500 });
  }
});

export const GET = async (req: Request, ctx: { params: { id: string } }) => {
  if (getRequestIdentity(req).isAdmin) {
    return getFullAdherent(req, ctx);
  }

  // Vue publique (page de vérification de la carte de membre, QR code) :
  // uniquement les informations imprimées sur la carte, jamais téléphone ni pièces d'identité
  try {
    const adherent = await prisma.adherent.findUnique({
      where: { id: ctx.params.id },
      select: { id: true, prenom: true, nom: true, quartier: true, statut: true },
    });
    if (!adherent) {
      return NextResponse.json({ success: false, message: "Non trouvé" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: adherent });
  } catch (error) {
    return NextResponse.json({ success: false, message: "Erreur serveur" }, { status: 500 });
  }
};

export const PUT = requirePermission('members.update', async (req: Request, { params }: { params: { id: string } }) => {
  // Optionnel: Vous pouvez décommenter withAuth pour protéger explicitement au niveau Node 
  // (le middleware Edge s'en charge déjà, mais au cas où).
  try {
    const data = await req.json();
    const updated = await (prisma.adherent as any).update({
      where: { id: params.id },
      data
    });
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return NextResponse.json({ success: false, message: "Erreur lors de la mise à jour" }, { status: 500 });
  }
});

export const DELETE = requirePermission('members.delete', async (req: Request, { params }: { params: { id: string } }) => {
  try {
    await (prisma.adherent as any).delete({
      where: { id: params.id }
    });
    return NextResponse.json({ success: true, message: "Supprimé avec succès" });
  } catch (error) {
    return NextResponse.json({ success: false, message: "Erreur lors de la suppression" }, { status: 500 });
  }
});
