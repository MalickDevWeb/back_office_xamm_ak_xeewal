export const runtime = 'nodejs';
import { NextResponse } from 'next/server';
import { config as envConfig } from '@/core/lib/env';
import { verify } from 'jsonwebtoken';
import { signCitizenToken } from '@/core/security/citizen-token';
import { prisma } from '../../../../../core/lib/prisma';

export async function GET(req: Request) {
  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ success: false, message: 'Non autorisé' }, { status: 401 });
    }

    const token = authHeader.split(' ')[1];
    const secret = envConfig.jwtSecret;
    const decoded = verify(token, secret) as any;

    if (decoded.role !== 'CITIZEN') {
      return NextResponse.json({ success: false, message: 'Accès réservé aux citoyens' }, { status: 403 });
    }

    const adherent = await prisma.adherent.findUnique({
      where: { id: decoded.id },
      select: {
        id: true,
        prenom: true,
        nom: true,
        telephone: true,
        quartier: true,
        profession: true,
        competences: true,
        statut: true,
        carteRectoUrl: true,
        createdAt: true
      }
    });

    if (!adherent) {
      return NextResponse.json({ success: false, message: 'Adhérent introuvable' }, { status: 404 });
    }

    // Expiration glissante : on renvoie un token neuf (remplace aussi les anciens tokens sans expiration)
    return NextResponse.json({ success: true, data: adherent, token: signCitizenToken(adherent) });
  } catch (error) {
    return NextResponse.json({ success: false, message: 'Token invalide ou expiré' }, { status: 401 });
  }
}
