import { NextResponse } from 'next/server';
import { prisma } from '@/core/lib/prisma';
import { RbacService } from './rbac.service';

/**
 * Garde-fous contre l'escalade de privilèges dans la gestion des admins, rôles et profils.
 *
 * Règles :
 * - seul un super administrateur peut accorder « tous les droits » (permission '*', rôle/profil système,
 *   ou rôle/profil nommé « Super Admin », que le moteur RBAC traite comme tout-puissant) ;
 * - un gestionnaire des droits (rbac.manage) ne peut accorder QUE des permissions qu'il possède lui-même ;
 * - on ne modifie pas son propre profil, et on ne touche pas à un super administrateur sans l'être.
 */

const RESERVED_NAME = /^\s*super[\s_-]*admin/i;

export const forbidden = (message: string) =>
  NextResponse.json({ success: false, message }, { status: 403 });

export function isReservedName(name?: unknown): boolean {
  return typeof name === 'string' && RESERVED_NAME.test(name);
}

/** Même définition du « super admin » que RbacService.can(). */
export async function isSuperAdmin(userId?: string | null): Promise<boolean> {
  if (!userId) return false;
  const user = await prisma.adminUser.findUnique({
    where: { id: userId },
    include: { profile: true, userRoles: { include: { role: true } } },
  });
  if (!user || !user.actif) return false;
  return (
    user.role === 'SUPER_ADMIN' ||
    !!user.profile?.isSystem ||
    isReservedName(user.profile?.name) ||
    user.userRoles.some((ur) => ur.role.isSystem || isReservedName(ur.role.name))
  );
}

/** Retourne un message d'erreur si userId ne peut pas accorder ces permissions, sinon null. */
export async function checkCanGrant(userId: string | null, slugs: unknown): Promise<string | null> {
  const list = Array.isArray(slugs) ? slugs.map(String) : [];
  if (await isSuperAdmin(userId)) return null;
  if (!userId) return 'Non authentifié';
  if (list.includes('*')) return 'Seul un super administrateur peut accorder tous les droits (*).';
  for (const slug of list) {
    if (!(await RbacService.can(userId, slug))) {
      return `Vous ne pouvez pas accorder la permission « ${slug} » que vous ne possédez pas vous-même.`;
    }
  }
  return null;
}

/** Droits conférés par un rôle (table Role) ou un profil (table Profile) à partir de son id. */
export async function getGrantsOf(id: string): Promise<{ found: boolean; isSystem: boolean; name: string; slugs: string[] }> {
  const role = await prisma.role.findUnique({
    where: { id },
    include: { rolePermissions: { include: { permission: true } } },
  }).catch(() => null);
  if (role) {
    return { found: true, isSystem: role.isSystem, name: role.name, slugs: role.rolePermissions.map((rp) => rp.permission.slug) };
  }
  const profile = await prisma.profile.findUnique({ where: { id } }).catch(() => null);
  if (profile) {
    return { found: true, isSystem: profile.isSystem, name: profile.name, slugs: (profile.permissions as string[]) || [] };
  }
  return { found: false, isSystem: false, name: '', slugs: [] };
}

/** Vérifie que userId peut attribuer ce rôle/profil à un compte. */
export async function checkCanAssign(userId: string | null, roleOrProfileId: string): Promise<string | null> {
  const grants = await getGrantsOf(roleOrProfileId);
  if (!grants.found) return null; // la route renverra sa propre erreur « introuvable »
  if ((grants.isSystem || isReservedName(grants.name)) && !(await isSuperAdmin(userId))) {
    return 'Seul un super administrateur peut attribuer un profil système / Super Admin.';
  }
  return checkCanGrant(userId, grants.slugs);
}

/**
 * Réservé au super administrateur TECHNIQUE : compte AdminUser dont role === 'SUPER_ADMIN'
 * (comptes de maintenance, masqués de la liste « Équipe » du client).
 * Un administrateur client, même avec tous les droits (permissions '*', rôle système), est refusé.
 * Utilisé pour les réglages sensibles et payants : fournisseurs Email / SMS / WhatsApp.
 */
export function requireTechnicalSuperAdmin<A extends any[]>(handler: (req: Request, ...args: A) => Promise<Response>) {
  return async (req: Request, ...args: A): Promise<Response> => {
    const headers = (req as any)?.headers;
    const id = typeof headers?.get === 'function' ? headers.get('x-user-id') : null;
    if (!id) return NextResponse.json({ success: false, message: 'Non authentifié' }, { status: 401 });
    const user = await prisma.adminUser.findUnique({ where: { id }, select: { role: true, actif: true } }).catch(() => null);
    if (!user || !user.actif || user.role !== 'SUPER_ADMIN') {
      return forbidden('Réservé au super administrateur technique (console Maintenance).');
    }
    return handler(req, ...args);
  };
}
