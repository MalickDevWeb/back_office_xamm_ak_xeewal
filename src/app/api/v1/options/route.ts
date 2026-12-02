import { validateInput, validationErrorResponse, OptionSchema } from '../../../../core/lib/validation';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../core/lib/prisma';
import { checkOptionPermission } from '@/core/security/option-permissions';

export const runtime = 'nodejs';



const DEFAULT_OPTIONS: Record<string, string[]> = {
  categorie_evenement: ['Causerie', 'Rencontre', 'Formation', 'Sport', 'Culture', 'Autre'],
};

// GET /api/v1/options?type=quartier
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type');

  try {
    // Première lecture des catégories d'événements : on reprend l'ancienne liste figée
    // (les événements existants gardent leur catégorie) ; ensuite l'admin la gère librement
    if (type && DEFAULT_OPTIONS[type] && (await prisma.option.count({ where: { type } })) === 0) {
      await prisma.option
        .createMany({
          data: DEFAULT_OPTIONS[type].map((label, i) => ({ type, value: label, label, ordre: i })),
          skipDuplicates: true,
        })
        .catch(() => null);
    }

    const options = await prisma.option.findMany({
      where: type ? { type, actif: true } : { actif: true },
      orderBy: [{ ordre: 'asc' }, { label: 'asc' }],
    });
    return NextResponse.json({ success: true, data: options });
  } catch (error) {
    return NextResponse.json({ success: false, message: 'Erreur base de données' }, { status: 500 });
  }
}

// POST /api/v1/options
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const validation = validateInput(OptionSchema, body);
    if (!validation.success) {
      return validationErrorResponse(validation.error);
    }
    const { type, value, label, ordre } = validation.data;

    const denied = await checkOptionPermission(request, 'create', type);
    if (denied) return denied;

    if (!type || !value || !label) {
      return NextResponse.json({ success: false, message: 'type, value et label requis' }, { status: 400 });
    }

    const option = await prisma.option.create({
      data: { type, value, label, ordre: ordre ?? 0 },
    });

    return NextResponse.json({ success: true, data: option }, { status: 201 });
  } catch (error: any) {
    if (error.code === 'P2002') {
      return NextResponse.json({ success: false, message: 'Cette option existe déjà' }, { status: 409 });
    }
    return NextResponse.json({ success: false, message: 'Erreur lors de la création' }, { status: 500 });
  }
}

// PUT /api/v1/options
export async function PUT(request: Request) {
  try {
    const denied = await checkOptionPermission(request, 'manage');
    if (denied) return denied;
    const { id, label, ordre, actif } = await request.json();

    if (!id) {
      return NextResponse.json({ success: false, message: 'ID requis' }, { status: 400 });
    }

    const option = await prisma.option.update({
      where: { id },
      data: { ...(label && { label }), ...(ordre !== undefined && { ordre }), ...(actif !== undefined && { actif }) },
    });

    return NextResponse.json({ success: true, data: option });
  } catch (error) {
    return NextResponse.json({ success: false, message: 'Erreur lors de la mise à jour' }, { status: 500 });
  }
}

// DELETE /api/v1/options?id=xxx
export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');

  const denied = await checkOptionPermission(request, 'manage');
  if (denied) return denied;

  if (!id) {
    return NextResponse.json({ success: false, message: 'ID requis' }, { status: 400 });
  }

  try {
    await prisma.option.delete({ where: { id } });
    return NextResponse.json({ success: true, message: 'Option supprimée' });
  } catch (error) {
    return NextResponse.json({ success: false, message: 'Erreur lors de la suppression' }, { status: 500 });
  }
}
