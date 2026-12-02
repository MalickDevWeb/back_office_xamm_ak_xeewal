import { NextResponse } from 'next/server';
import { prisma } from '@/core/lib/prisma';
import { RedisService } from '@/core/services/redis.service';
import { requirePermission } from '@/core/security/permission.guard';
import { getRequestIdentity } from '@/core/security/request-identity';
import { forbidden, isReservedName, isSuperAdmin, checkCanGrant, checkCanAssign, getGrantsOf } from '@/core/security/rbac-guards';

// GET /api/v1/rbac/roles/[id]
async function handleGET(request: Request, { params }: { params: { id: string } }) {
  try {
    const { id } = params;

    const role = await prisma.role.findUnique({
      where: { id },
      include: {
        rolePermissions: {
          include: { permission: true }
        }
      }
    });

    if (!role) {
      return NextResponse.json({ success: false, message: 'Role not found' }, { status: 404 });
    }

    const formattedRole = {
      id: role.id,
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      permissions: role.rolePermissions.map(rp => rp.permission.slug)
    };

    return NextResponse.json({ success: true, data: formattedRole });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// PUT /api/v1/rbac/roles/[id]
async function handlePUT(request: Request, { params }: { params: { id: string } }) {
  try {
    const { id } = params;
    const body = await request.json();
    const { name, description, permissions } = body;

    const meId = getRequestIdentity(request).id;
    const current = await getGrantsOf(id);
    if (!current.found) return NextResponse.json({ success: false, message: 'Rôle introuvable' }, { status: 404 });
    const superAdmin = await isSuperAdmin(meId);
    if ((current.isSystem || isReservedName(current.name) || isReservedName(name)) && !superAdmin) {
      return forbidden('Seul un super administrateur peut modifier ce rôle.');
    }
    const grantError = await checkCanGrant(meId, permissions);
    if (grantError) return forbidden(grantError);

    // 1. Mettre à jour le rôle
    const role = await prisma.role.update({
      where: { id },
      data: {
        name,
        description
      }
    });

    // 2. Mettre à jour les permissions si fournies
    if (permissions && Array.isArray(permissions)) {
      // Supprimer les anciennes permissions
      await prisma.rolePermission.deleteMany({
        where: { roleId: id }
      });

      if (permissions.length > 0) {
        // Trouver les IDs des nouvelles permissions
        const permissionRecords = await prisma.permission.findMany({
          where: { slug: { in: permissions } }
        });

        // Assigner les nouvelles permissions
        if (permissionRecords.length > 0) {
          await prisma.rolePermission.createMany({
            data: permissionRecords.map(p => ({
              roleId: id,
              permissionId: p.id
            }))
          });
        }
      }
    }

    // Invalider le cache des rôles
    await RedisService.invalidateByPrefix('rbac:roles:');

    return NextResponse.json({ success: true, data: role });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// DELETE /api/v1/rbac/roles/[id]
async function handleDELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const { id } = params;

    const current = await getGrantsOf(id);
    if (!current.found) return NextResponse.json({ success: false, message: 'Rôle introuvable' }, { status: 404 });
    if (current.isSystem) return forbidden('Un rôle système ne peut pas être supprimé.');
    if (isReservedName(current.name) && !(await isSuperAdmin(getRequestIdentity(request).id))) {
      return forbidden('Seul un super administrateur peut supprimer ce rôle.');
    }

    await prisma.role.delete({
      where: { id }
    });

    // Invalider le cache des rôles
    await RedisService.invalidateByPrefix('rbac:roles:');

    return NextResponse.json({ success: true, message: 'Role deleted successfully' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// Contrôle d'accès : lecture = settings.read, modification = rbac.manage
export const GET = requirePermission('settings.read', handleGET);
export const PUT = requirePermission('rbac.manage', handlePUT);
export const DELETE = requirePermission('rbac.manage', handleDELETE);
