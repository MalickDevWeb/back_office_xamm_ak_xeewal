export const runtime = 'nodejs';
import { validateInput, validationErrorResponse, AdherentSchema } from '../../../../core/lib/validation';
import { NextResponse } from 'next/server';
import { config as envConfig } from '@/core/lib/env';
import { prisma } from '../../../../core/lib/prisma';
import { signCitizenToken } from '@/core/security/citizen-token';
import { getRequestIdentity } from '@/core/security/request-identity';
import { RbacService } from '@/core/security/rbac.service';
import { requirePermission } from '../../../../core/security/permission.guard';

// Liste des adhérents : admins ayant la permission members.read, et super-admins terrain
const listAdherents = async (req: Request) => {
  try {
    const url = new URL(req.url);
    const searchParams = url.searchParams;

    // Build dynamic where clause from query parameters
    const where: any = {};

    // Filter by telephone (unique person identifier)
    const telephone = searchParams.get('telephone');
    if (telephone) {
      where.telephone = telephone;
    }

    // Filter by nom
    const nom = searchParams.get('nom');
    if (nom) {
      where.nom = { contains: nom, mode: 'insensitive' };
    }

    // Filter by quartier
    const quartier = searchParams.get('quartier');
    if (quartier) {
      where.quartier = quartier;
    }

    // Filter by localité
    const localite = searchParams.get('localite');
    if (localite) {
      where.localite = localite;
    }

    const statut = searchParams.get('statut');
    if (statut) {
      where.statut = statut;
    }

    const agentTerrainId = searchParams.get('agentTerrainId');
    if (agentTerrainId) {
      where.agentTerrainId = agentTerrainId;
    }

    const centreVote = searchParams.get('centreVote');
    if (centreVote) {
      where.centreVote = centreVote;
    }

    const bureauVote = searchParams.get('bureauVote');
    if (bureauVote) {
      where.bureauVote = bureauVote;
    }

    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    const limitParam = searchParams.get('limit');
    const pageParam = searchParams.get('page');
    const allParam = searchParams.get('all');

    let take: number | undefined = undefined;
    let skip: number | undefined = undefined;

    if (limitParam && allParam !== 'true') {
      const parsedLimit = parseInt(limitParam, 10);
      if (!isNaN(parsedLimit) && parsedLimit > 0) {
        take = Math.min(parsedLimit, 200);
        const parsedPage = pageParam ? parseInt(pageParam, 10) : 1;
        skip = (Math.max(parsedPage, 1) - 1) * take;
      }
    }

    let adherents: any[];
    let total: number;

    if (take !== undefined) {
      const [countResult, listResult] = await Promise.all([
        prisma.adherent.count({ where }),
        prisma.adherent.findMany({
          where,
          take,
          skip,
          orderBy: { createdAt: 'desc' }
        })
      ]);
      total = countResult;
      adherents = listResult;
    } else {
      adherents = await prisma.adherent.findMany({
        where,
        orderBy: { createdAt: 'desc' }
      });
      total = adherents.length;
    }

    const responseHeaders = new Headers();
    // Cache optimisé : les requêtes rapprochées répondent en 0ms
    responseHeaders.set('Cache-Control', 'private, max-age=15, stale-while-revalidate=30');

    return NextResponse.json({
      success: true,
      data: adherents,
      total,
      filters: { telephone, nom, quartier, localite, statut, agentTerrainId, centreVote, bureauVote, startDate, endDate }
    }, {
      headers: responseHeaders
    });
  } catch (error) {
    console.error('GET /adherents error:', error);
    return NextResponse.json({ success: false, message: "Erreur base de données" }, { status: 500 });
  }
};

// Adhésion publique (formulaire « Adhérer » du site) : pas de compte requis
export const POST = async (req: Request) => {
  try {
    const data = await req.json();
    const validation = validateInput(AdherentSchema, data);
    if (!validation.success) {
      return validationErrorResponse(validation.error);
    }

    // Map frontend fields to Prisma fields
    const payload: any = {
      prenom: data.prenom || data.prenom_citoyen || '',
      nom: data.nom || data.nom_citoyen || '',
      telephone: data.telephone || data.telephone_citoyen || '',
      quartier: data.quartier || '',

      profession: data.profession || data.pole || null,
      competences: data.competences || data.motivation || null,
      disponibilite: data.disponibilite || null,
      carteRectoUrl: data.carteRectoUrl || data.recto || null,
      carteVersoUrl: data.carteVersoUrl || data.verso || null,
      statut: 'NOUVEAU',
      poleId: data.poleId || null
    };

    // Seul un admin ayant le droit members.create peut fixer le statut à la création.
    // Un visiteur (formulaire public) est toujours enregistré « NOUVEAU » : il doit être validé.
    const me = getRequestIdentity(req);
    if (data.statut && me.isAdmin && me.id && (await RbacService.can(me.id, 'members.create'))) {
      payload.statut = data.statut;
    }

    const existing = await prisma.adherent.findFirst({
      where: { telephone: payload.telephone }
    });
    if (existing) {
      return NextResponse.json(
        { success: false, message: 'Ce numéro de téléphone est déjà enregistré.' },
        { status: 409 }
      );
    }

    const newAdherent = await prisma.adherent.create({ data: payload });

    // Token citoyen (expire après 180 jours, renouvelé via GET /citoyen/me)
    const citizenToken = signCitizenToken(newAdherent);

    return NextResponse.json({ 
      success: true, 
      data: newAdherent,
      token: citizenToken
    }, { status: 201 });
  } catch (error: any) {
    console.error('POST /adherents error:', error);
    return NextResponse.json({ success: false, message: "Erreur lors de la création", error: error.message }, { status: 500 });
  }
};

const listAdherentsAsAdmin = requirePermission('members.read', listAdherents);

export const GET = async (req: Request) => {
  if (getRequestIdentity(req).role === 'SUPER_ADMIN_TERRAIN') {
    return listAdherents(req);
  }
  return listAdherentsAsAdmin(req);
};
