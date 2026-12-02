import { NextResponse } from 'next/server';
import { getRequestIdentity } from './request-identity';
import { RbacService } from './rbac.service';

/**
 * Contrôle d'accès à placer en tête d'une route : l'appelant doit posséder AU MOINS UNE
 * des permissions indiquées (le super administrateur passe toujours).
 * Retourne null si l'accès est accordé, sinon la réponse 401 / 403 à renvoyer.
 *
 * allowRoles : rôles « non administrateurs » autorisés en plus (ex. SUPER_ADMIN_TERRAIN
 * pour la gestion de ses agents), déjà limités par la liste blanche du middleware.
 */
export async function requireAnyPermission(
  req: Request,
  permissions: string[],
  opts: { allowRoles?: string[] } = {}
): Promise<NextResponse | null> {
  const me = getRequestIdentity(req);
  if (!me.id) return NextResponse.json({ success: false, message: 'Non authentifié' }, { status: 401 });
  if (opts.allowRoles?.includes(me.role)) return null;
  if (me.isAdmin) {
    for (const permission of permissions) {
      if (await RbacService.can(me.id, permission)) return null;
    }
  }
  return NextResponse.json(
    { success: false, message: `Accès refusé. Permission requise : ${permissions.join(' ou ')}.` },
    { status: 403 }
  );
}
