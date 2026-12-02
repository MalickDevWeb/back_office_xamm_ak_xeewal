import { NextResponse } from 'next/server';
import { getRequestIdentity } from './request-identity';
import { RbacService } from './rbac.service';

/**
 * Droits sur les listes d'options (quartiers, catégories…).
 *
 * - Créer une catégorie d'activité / d'événement : droit de créer ou modifier ce module
 *   (l'admin peut ajouter une catégorie directement depuis le formulaire).
 * - Tout le reste (autres listes, renommer, désactiver, supprimer) : settings.update.
 */
const CATEGORY_CREATE_PERMISSIONS: Record<string, string[]> = {
  categorie_activite: ['activities.create', 'activities.update'],
  categorie_evenement: ['events.create', 'events.update'],
};

/** Retourne null si autorisé, sinon la réponse d'erreur à renvoyer. */
export async function checkOptionPermission(
  request: Request,
  action: 'create' | 'manage',
  type?: string
): Promise<NextResponse | null> {
  const me = getRequestIdentity(request);
  if (!me.id) return NextResponse.json({ success: false, message: 'Non authentifié' }, { status: 401 });
  if (!me.isAdmin) return NextResponse.json({ success: false, message: 'Accès refusé' }, { status: 403 });

  const accepted = ['settings.update'];
  if (action === 'create' && type && CATEGORY_CREATE_PERMISSIONS[type]) {
    accepted.push(...CATEGORY_CREATE_PERMISSIONS[type]);
  }
  for (const permission of accepted) {
    if (await RbacService.can(me.id, permission)) return null;
  }
  return NextResponse.json(
    { success: false, message: `Accès refusé. Permission requise : ${accepted.join(' ou ')}.` },
    { status: 403 }
  );
}
