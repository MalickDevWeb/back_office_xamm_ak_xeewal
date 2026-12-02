export const runtime = 'nodejs';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../../core/lib/prisma';
import { withAuth } from '../../../../../core/middlewares/authGuard';
import { requirePermission } from '../../../../../core/security/permission.guard';
import { validateInput, validationErrorResponse, AdherentSchema } from '@/core/lib/validation';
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

// Champs modifiables par l'admin (les champs internes comme id ou createdAt sont ignorés)
const EDITABLE_FIELDS = [
  'prenom', 'nom', 'telephone', 'quartier', 'profession', 'competences', 'disponibilite',
  'carteRectoUrl', 'carteVersoUrl', 'statut', 'poleId', 'centreVote', 'bureauVote',
] as const;

const notFound = () => NextResponse.json({ success: false, message: "Adhérent introuvable" }, { status: 404 });

export const PUT = requirePermission('members.update', async (req: Request, { params }: { params: { id: string } }) => {
  try {
    const body = await req.json();
    const data: Record<string, unknown> = {};
    for (const key of EDITABLE_FIELDS) {
      if (body[key] !== undefined) data[key] = body[key] === '' ? null : body[key];
    }

    // Mêmes règles qu'à la création (téléphone sénégalais, statut autorisé, URLs valides…)
    const validation = validateInput(AdherentSchema.partial(), data);
    if (!validation.success) {
      return validationErrorResponse(validation.error);
    }
    for (const key of ['prenom', 'nom', 'telephone', 'quartier'] as const) {
      if (key in data && !data[key]) {
        return NextResponse.json({ success: false, message: `Le champ ${key} ne peut pas être vide` }, { status: 400 });
      }
    }

    if (typeof data.telephone === 'string') {
      const other = await prisma.adherent.findFirst({
        where: { telephone: data.telephone, NOT: { id: params.id } },
        select: { id: true },
      });
      if (other) {
        return NextResponse.json(
          { success: false, message: 'Ce numéro de téléphone est déjà utilisé par un autre adhérent.' },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.adherent.update({ where: { id: params.id }, data: data as any });
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    if (error?.code === 'P2025') return notFound();
    console.error('PUT /adherents/[id] error:', error);
    return NextResponse.json({ success: false, message: "Erreur lors de la mise à jour" }, { status: 500 });
  }
});

export const DELETE = requirePermission('members.delete', async (req: Request, { params }: { params: { id: string } }) => {
  try {
    await prisma.adherent.delete({ where: { id: params.id } });
    return NextResponse.json({ success: true, message: "Supprimé avec succès" });
  } catch (error: any) {
    if (error?.code === 'P2025') return notFound();
    console.error('DELETE /adherents/[id] error:', error);
    return NextResponse.json({ success: false, message: "Erreur lors de la suppression" }, { status: 500 });
  }
});
