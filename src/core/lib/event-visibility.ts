import { prisma } from './prisma';

/**
 * Visibilité publique des événements, réglée par le super administrateur
 * (console /maintenance_sat → Système & maintenance).
 * Stockée dans la table Settings (clé EVENTS_PUBLIC_STATUSES, ex. « A_VENIR,EN_COURS ») :
 * aucune modification du schéma de la base.
 */
export const EVENT_STATUSES = ['BROUILLON', 'A_VENIR', 'EN_COURS', 'TERMINE', 'ANNULE'] as const;
export const EVENTS_VISIBILITY_KEY = 'EVENTS_PUBLIC_STATUSES';
/** Par défaut (réglage jamais enregistré) : comportement actuel, tout sauf les brouillons. */
export const DEFAULT_PUBLIC_EVENT_STATUSES = ['A_VENIR', 'EN_COURS', 'TERMINE', 'ANNULE'];

export async function getPublicEventStatuses(): Promise<string[]> {
  const row = await prisma.settings.findUnique({ where: { key: EVENTS_VISIBILITY_KEY } }).catch(() => null);
  if (!row) return DEFAULT_PUBLIC_EVENT_STATUSES;
  return String(row.value || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => (EVENT_STATUSES as readonly string[]).includes(s));
}
