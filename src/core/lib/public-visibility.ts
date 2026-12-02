import { prisma } from './prisma';
import { getRequestIdentity } from '../security/request-identity';
import { EVENT_STATUSES, EVENTS_VISIBILITY_KEY, DEFAULT_PUBLIC_EVENT_STATUSES } from './event-visibility';

/**
 * Statuts visibles sur le site public, réglés par l'admin module par module
 * (même principe que l'Agenda) et stockés dans Settings — aucun changement de schéma.
 *
 * Le filtrage se fait CÔTÉ SERVEUR : un statut masqué n'est plus lisible par l'API publique.
 * Les administrateurs connectés voient tout (sauf s'ils demandent la vue visiteur : ?public=1).
 */
export interface VisibilityModule {
  /** Clé dans la table Settings. */
  key: string;
  /** Statuts possibles, dans l'ordre d'affichage. */
  statuses: readonly string[];
  /** Statuts visibles tant que l'admin n'a rien enregistré. */
  defaults: readonly string[];
  /** Droit nécessaire pour modifier le réglage. */
  permission: string;
  label: string;
}

export const VISIBILITY_MODULES = {
  evenements: {
    key: EVENTS_VISIBILITY_KEY,
    statuses: EVENT_STATUSES,
    defaults: DEFAULT_PUBLIC_EVENT_STATUSES,
    permission: 'events.update',
    label: 'Événements',
  },
  activites: {
    key: 'ACTIVITES_PUBLIC_STATUSES',
    statuses: ['PUBLIE', 'BROUILLON'],
    defaults: ['PUBLIE'],
    permission: 'activities.update',
    label: 'Activités',
  },
  poles: {
    key: 'POLES_PUBLIC_STATUSES',
    statuses: ['PUBLIE', 'BROUILLON'],
    defaults: ['PUBLIE'],
    permission: 'poles.update',
    label: "Pôles d'action",
  },
  sondages: {
    key: 'SONDAGES_PUBLIC_STATUSES',
    statuses: ['ACTIF', 'CLOS'],
    defaults: ['ACTIF'],
    permission: 'sondages.update',
    label: 'Sondages',
  },
} satisfies Record<string, VisibilityModule>;

export type VisibilityModuleId = keyof typeof VISIBILITY_MODULES;

export function isVisibilityModule(id: string): id is VisibilityModuleId {
  return Object.prototype.hasOwnProperty.call(VISIBILITY_MODULES, id);
}

export async function getPublicStatuses(moduleId: VisibilityModuleId): Promise<string[]> {
  const mod: VisibilityModule = VISIBILITY_MODULES[moduleId];
  const row = await prisma.settings.findUnique({ where: { key: mod.key } }).catch(() => null);
  if (!row) return [...mod.defaults];
  return String(row.value || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => mod.statuses.includes(s));
}

/** Vue visiteur : pas d'admin connecté, ou admin qui demande explicitement la vue du site (?public=1). */
export function isVisitorRequest(req: Request): boolean {
  const url = new URL(req.url);
  return url.searchParams.get('public') === '1' || !getRequestIdentity(req).isAdmin;
}

/** Statuts autorisés pour cette requête : null = pas de filtre (administrateur). */
export async function allowedStatusesFor(req: Request, moduleId: VisibilityModuleId): Promise<string[] | null> {
  return isVisitorRequest(req) ? getPublicStatuses(moduleId) : null;
}

/** Ancienne valeur « CLOTURE » (bouton Clôturer) = statut officiel « CLOS ». */
export function normalizeSondageStatut(statut: string | null | undefined): string {
  const s = String(statut || '').toUpperCase();
  return s === 'CLOTURE' || s === 'CLOTURÉ' || s === 'FERME' ? 'CLOS' : s || 'ACTIF';
}
