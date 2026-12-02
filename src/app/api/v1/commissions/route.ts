export const runtime = 'nodejs';
import { validateInput, validationErrorResponse, CommissionSchema } from '../../../../core/lib/validation';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../core/lib/prisma';
import { requireAnyPermission } from '@/core/security/require-any-permission';

export async function GET(req: Request) {
  const denied = await requireAnyPermission(req, ['commissions.read']);
  if (denied) return denied;
  try {
    const commissions = await prisma.commission.findMany({ orderBy: { createdAt: 'asc' } });
    return NextResponse.json({ success: true, data: commissions, total: commissions.length });
  } catch (error) {
    return NextResponse.json({ success: false, message: "Erreur base de données" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const denied = await requireAnyPermission(req, ['commissions.create']);
  if (denied) return denied;
  try {
    const data = await req.json();
    const validation = validateInput(CommissionSchema, data);
    if (!validation.success) {
      return validationErrorResponse(validation.error);
    }
    const newComm = await prisma.commission.create({ data });
    return NextResponse.json({ success: true, data: newComm }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ success: false, message: "Erreur lors de la création" }, { status: 500 });
  }
}
