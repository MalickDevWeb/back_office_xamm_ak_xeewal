export const runtime = 'nodejs';
import { validateInput, validationErrorResponse, EvenementSchema } from '../../../../core/lib/validation';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../core/lib/prisma';
import { requirePermission } from '../../../../core/security/permission.guard';
import { getRequestIdentity } from '@/core/security/request-identity';
import { getPublicEventStatuses } from '@/core/lib/event-visibility';
import { resolveEventStatus, withEffectiveStatus } from '@/core/lib/event-status';

// Lecture publique : contenu affiché sur le site (les écritures restent réservées aux admins)
export const GET = async (req: Request) => {
  try {
    const url = new URL(req.url);
    const searchParams = url.searchParams;

    const where: any = {};

    // Le statut affiché est calculé à partir de la date et des heures (sauf Annulé / Brouillon) :
    // les filtres par statut s'appliquent donc APRÈS ce calcul, pas sur la valeur enregistrée
    const statut = searchParams.get('statut');
    let allowed: string[] | null = null;

    // Site public : seuls les statuts autorisés par le super administrateur sont visibles
    // (les administrateurs voient tout, y compris les brouillons)
    // « ?public=1 » : le site public demande toujours la vue visiteur, même si un admin est connecté
    if (searchParams.get('public') === '1' || !getRequestIdentity(req).isAdmin) {
      allowed = await getPublicEventStatuses();
      if (statut && !allowed.includes(statut)) {
        return NextResponse.json({ success: true, data: [], total: 0 });
      }
    }

    const categorie = searchParams.get('categorie');
    if (categorie) where.categorie = categorie;

    const from = searchParams.get('from');
    const to = searchParams.get('to');
    if (from || to) {
      where.date = {};
      if (from) (where.date as any).gte = new Date(from);
      if (to) (where.date as any).lte = new Date(to);
    }

    const rows = await prisma.evenement.findMany({
      where,
      orderBy: { date: 'asc' }
    });

    const now = new Date();
    const evenements = rows
      .map((ev) => withEffectiveStatus(ev, now))
      .filter((ev) => (!statut || ev.statut === statut) && (!allowed || allowed.includes(ev.statut)));

    // Garde la base alignée (compteurs, exports) sans bloquer la réponse
    const stale = rows.filter((r) => r.statut !== withEffectiveStatus(r, now).statut);
    if (stale.length) {
      Promise.all(
        stale.slice(0, 50).map((r) =>
          prisma.evenement.update({ where: { id: r.id }, data: { statut: withEffectiveStatus(r, now).statut } })
        )
      ).catch(() => null);
    }

    return NextResponse.json({
      success: true,
      data: evenements,
      total: evenements.length
    });
  } catch (error) {
    console.error('GET /evenements error:', error);
    return NextResponse.json({ success: false, message: "Erreur base de données" }, { status: 500 });
  }
};

export const POST = requirePermission('events.create', async (req: Request) => {
  try {
    const data = await req.json();
    const validation = validateInput(EvenementSchema, data);
    if (!validation.success) {
      return validationErrorResponse(validation.error);
    }

    const evenement = await prisma.evenement.create({
      data: {
        titre: validation.data.titre,
        description: validation.data.description,
        date: new Date(validation.data.date),
        heureDebut: validation.data.heureDebut,
        heureFin: validation.data.heureFin,
        lieu: validation.data.lieu,
        categorie: validation.data.categorie,
        // Calculé à partir de la date (sauf Annulé / Brouillon choisis par l'admin)
        statut: resolveEventStatus(validation.data.statut, {
          date: validation.data.date,
          heureDebut: validation.data.heureDebut,
          heureFin: validation.data.heureFin,
        })
      }
    });

    return NextResponse.json({ success: true, data: withEffectiveStatus(evenement) }, { status: 201 });
  } catch (error) {
    console.error('POST /evenements error:', error);
    return NextResponse.json({ success: false, message: "Erreur lors de la création" }, { status: 500 });
  }
});

