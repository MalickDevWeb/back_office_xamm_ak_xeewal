export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
import { NextResponse } from 'next/server';
import { prisma } from '../../../../core/lib/prisma';
import { validateInput, validationErrorResponse, SettingsSchema } from '../../../../core/lib/validation';
import { requirePermission } from '../../../../core/security/permission.guard';

/**
 * Clés qui ne doivent jamais être stockées ni renvoyées : ces paramètres sont lus
 * par le site public. (Un ancien bug enregistrait le champ « currentPassword ».)
 */
const isSensitiveKey = (key: string) =>
  key.startsWith('SECRET_') || /password|passwd|secret|token|api_?key|private/i.test(key);

// Lecture publique : le site affiche ces paramètres (coordonnées, réseaux sociaux, mode maintenance)
export const GET = async () => {
  try {
    const settings = await prisma.settings.findMany();
    const data = settings.reduce((acc: any, curr) => {
      if (!isSensitiveKey(curr.key)) {
        acc[curr.key] = curr.value;
      }
      return acc;
    }, {});

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('GET /settings error:', error);
    return NextResponse.json({ success: false, message: "Erreur base de données", error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
};

export const POST = requirePermission('settings.update', async (req: Request) => {
  try {
    const body = await req.json();
    const validation = validateInput(SettingsSchema, body);
    if (!validation.success) {
      return validationErrorResponse(validation.error);
    }
    // EVENTS_PUBLIC_STATUSES : réglé uniquement depuis la console du super administrateur
    const keys = Object.keys(body).filter((key) => !isSensitiveKey(key) && key !== 'EVENTS_PUBLIC_STATUSES');

    for (const key of keys) {
      await prisma.settings.upsert({
        where: { key },
        update: { value: body[key].toString() },
        create: { key, value: body[key].toString() }
      });
    }

    return NextResponse.json({ success: true, message: "Paramètres mis à jour" }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ success: false, message: "Erreur lors de la mise à jour" }, { status: 500 });
  }
});
