export const runtime = 'nodejs';
import { NextRequest, NextResponse } from 'next/server';
import { getCorsHeaders } from '@/core/lib/cors';
import { ProfileService } from '@/features/profiles/services/profile.service';
import { requirePermission } from '@/core/security/permission.guard';
import { getRequestIdentity } from '@/core/security/request-identity';
import { forbidden, isReservedName, isSuperAdmin, checkCanGrant, checkCanAssign, getGrantsOf } from '@/core/security/rbac-guards';

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: getCorsHeaders(req) });
}

async function handleGET(req: NextRequest) {
  const corsHeaders = getCorsHeaders(req);
  try {
    const profiles = await ProfileService.getAllProfiles();
    return NextResponse.json(
      { success: true, data: profiles },
      { headers: corsHeaders }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error?.message || 'Erreur lors de la récupération des profils' },
      { status: 500, headers: corsHeaders }
    );
  }
}

async function handlePOST(req: NextRequest) {
  const corsHeaders = getCorsHeaders(req);
  try {
    const body = await req.json();

    if (!body.name || !body.name.trim()) {
      return NextResponse.json(
        { success: false, message: 'Le nom du profil est obligatoire' },
        { status: 400, headers: corsHeaders }
      );
    }

    {
      const meId = getRequestIdentity(req).id;
      if (isReservedName(body.name) && !(await isSuperAdmin(meId))) return forbidden('Ce nom de profil est réservé au super administrateur.');
      const grantError = await checkCanGrant(meId, body.permissions);
      if (grantError) return forbidden(grantError);
    }

    const profile = await ProfileService.createProfile({
      name: body.name,
      description: body.description,
      permissions: Array.isArray(body.permissions) ? body.permissions : [],
    });

    return NextResponse.json(
      { success: true, message: 'Profil créé avec succès', data: profile },
      { status: 201, headers: corsHeaders }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error?.message || 'Erreur lors de la création du profil' },
      { status: 400, headers: corsHeaders }
    );
  }
}

// Contrôle d'accès : lecture = settings.read, modification = rbac.manage
export const GET = requirePermission('settings.read', handleGET);
export const POST = requirePermission('rbac.manage', handlePOST);
