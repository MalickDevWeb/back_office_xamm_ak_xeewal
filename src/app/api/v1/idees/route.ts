export const runtime = 'nodejs';
import { validateInput, validationErrorResponse, IdeeSchema } from '../../../../core/lib/validation';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../core/lib/prisma';
import { requireAnyPermission } from '@/core/security/require-any-permission';

export async function GET(req: Request) {
  const denied = await requireAnyPermission(req, ['idees.read']);
  if (denied) return denied;
  try {
    const idees = await prisma.idee.findMany({ orderBy: { votes: 'desc' } });
    return NextResponse.json({ success: true, data: idees, total: idees.length });
  } catch (error) {
    return NextResponse.json({ success: false, message: "Erreur base de données" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const data = await req.json();
    const validation = validateInput(IdeeSchema, data);
    if (!validation.success) {
      return validationErrorResponse(validation.error);
    }
    const newIdee = await prisma.idee.create({ data });
    return NextResponse.json({ success: true, data: newIdee }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ success: false, message: "Erreur lors de la création" }, { status: 500 });
  }
}
