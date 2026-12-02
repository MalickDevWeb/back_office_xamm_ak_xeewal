/**
 * Statut d'un événement calculé à partir de sa date et de ses heures.
 *
 * - À venir  : avant l'heure de début
 * - En cours : entre le début et la fin
 * - Terminé  : après la fin
 * Seuls « Annulé » et « Brouillon » sont des choix manuels (ils ne se déduisent pas d'une date).
 *
 * Fuseau : le Sénégal est en UTC+0 toute l'année (pas d'heure d'été) ; la date est stockée
 * à minuit UTC et les heures « HH:MM » sont donc directement des heures UTC.
 * Sans heure de début : à partir de 00:00. Sans heure de fin : jusqu'à 23:59 le même jour.
 * Heure de fin avant l'heure de début (ex. 22:00 → 02:00) : la fin est le lendemain.
 */
export const MANUAL_EVENT_STATUSES = ['ANNULE', 'BROUILLON'] as const;
export type AutoEventStatus = 'A_VENIR' | 'EN_COURS' | 'TERMINE';

export function isManualEventStatus(statut: string | null | undefined): boolean {
  return (MANUAL_EVENT_STATUSES as readonly string[]).includes(String(statut || ''));
}

function parseTime(t: string | null | undefined): number | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(t || '').trim());
  return m ? (Number(m[1]) * 60 + Number(m[2])) * 60_000 : null;
}

/** Début et fin de l'événement (en millisecondes). */
export function eventWindow(ev: { date: Date | string; heureDebut?: string | null; heureFin?: string | null }) {
  const d = new Date(ev.date);
  const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const startOffset = parseTime(ev.heureDebut);
  const endOffset = parseTime(ev.heureFin);
  const start = day + (startOffset ?? 0);
  let end = endOffset !== null ? day + endOffset : day + 24 * 3_600_000 - 1;
  if (endOffset !== null && startOffset !== null && endOffset <= startOffset) end += 24 * 3_600_000;
  return { start, end };
}

export function computeEventStatus(
  ev: { date: Date | string; heureDebut?: string | null; heureFin?: string | null },
  now: Date = new Date()
): AutoEventStatus {
  const { start, end } = eventWindow(ev);
  const t = now.getTime();
  if (t < start) return 'A_VENIR';
  if (t <= end) return 'EN_COURS';
  return 'TERMINE';
}

/** Statut à enregistrer : le choix manuel (Annulé, Brouillon) est respecté, sinon il est calculé. */
export function resolveEventStatus(
  requested: string | null | undefined,
  ev: { date: Date | string; heureDebut?: string | null; heureFin?: string | null },
  now: Date = new Date()
): string {
  return isManualEventStatus(requested) ? String(requested) : computeEventStatus(ev, now);
}

/** Événement tel qu'affiché : statut réel du moment + indicateur « calculé automatiquement ». */
export function withEffectiveStatus<T extends { date: Date | string; heureDebut?: string | null; heureFin?: string | null; statut: string }>(
  ev: T,
  now: Date = new Date()
): T & { statutAuto: boolean } {
  if (isManualEventStatus(ev.statut)) return { ...ev, statutAuto: false };
  return { ...ev, statut: computeEventStatus(ev, now), statutAuto: true };
}
