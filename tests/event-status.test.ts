import { computeEventStatus, resolveEventStatus, withEffectiveStatus } from '../src/core/lib/event-status';

// Dakar = UTC+0 : les heures « HH:MM » sont des heures UTC
const at = (iso: string) => new Date(iso);
const ev = (date: string, heureDebut?: string | null, heureFin?: string | null) => ({
  date: `${date}T00:00:00.000Z`,
  heureDebut,
  heureFin,
});

describe('Statut automatique des événements', () => {
  const tournoi = ev('2026-12-02', '16:00', '18:00');

  it('à venir avant le début', () => {
    expect(computeEventStatus(tournoi, at('2026-12-02T15:59:00Z'))).toBe('A_VENIR');
    expect(computeEventStatus(tournoi, at('2026-11-30T10:00:00Z'))).toBe('A_VENIR');
  });

  it('en cours entre le début et la fin (bornes comprises)', () => {
    expect(computeEventStatus(tournoi, at('2026-12-02T16:00:00Z'))).toBe('EN_COURS');
    expect(computeEventStatus(tournoi, at('2026-12-02T17:30:00Z'))).toBe('EN_COURS');
    expect(computeEventStatus(tournoi, at('2026-12-02T18:00:00Z'))).toBe('EN_COURS');
  });

  it('terminé après la fin', () => {
    expect(computeEventStatus(tournoi, at('2026-12-02T18:01:00Z'))).toBe('TERMINE');
    expect(computeEventStatus(tournoi, at('2027-01-01T00:00:00Z'))).toBe('TERMINE');
  });

  it('sans heures : toute la journée', () => {
    const journee = ev('2026-12-02');
    expect(computeEventStatus(journee, at('2026-12-01T23:59:00Z'))).toBe('A_VENIR');
    expect(computeEventStatus(journee, at('2026-12-02T00:00:00Z'))).toBe('EN_COURS');
    expect(computeEventStatus(journee, at('2026-12-02T23:59:00Z'))).toBe('EN_COURS');
    expect(computeEventStatus(journee, at('2026-12-03T00:00:00Z'))).toBe('TERMINE');
  });

  it('début sans heure de fin : en cours jusqu’à la fin de la journée', () => {
    const e = ev('2026-12-02', '09:00', null);
    expect(computeEventStatus(e, at('2026-12-02T08:59:00Z'))).toBe('A_VENIR');
    expect(computeEventStatus(e, at('2026-12-02T22:00:00Z'))).toBe('EN_COURS');
    expect(computeEventStatus(e, at('2026-12-03T00:01:00Z'))).toBe('TERMINE');
  });

  it('soirée qui finit après minuit', () => {
    const soiree = ev('2026-12-31', '22:00', '02:00');
    expect(computeEventStatus(soiree, at('2027-01-01T01:30:00Z'))).toBe('EN_COURS');
    expect(computeEventStatus(soiree, at('2027-01-01T02:01:00Z'))).toBe('TERMINE');
  });

  it('accepte une date reçue avec une heure (ISO complet) ou un objet Date', () => {
    expect(computeEventStatus({ date: new Date('2026-12-02T00:00:00Z'), heureDebut: '16:00' }, at('2026-12-02T17:00:00Z'))).toBe('EN_COURS');
  });

  it('Annulé et Brouillon restent des choix manuels', () => {
    expect(resolveEventStatus('ANNULE', tournoi, at('2026-12-02T17:00:00Z'))).toBe('ANNULE');
    expect(resolveEventStatus('BROUILLON', tournoi, at('2026-12-02T17:00:00Z'))).toBe('BROUILLON');
  });

  it('un statut automatique envoyé par le navigateur est recalculé (la date décide)', () => {
    expect(resolveEventStatus('A_VENIR', tournoi, at('2026-12-03T10:00:00Z'))).toBe('TERMINE');
    expect(resolveEventStatus(undefined, tournoi, at('2026-12-01T10:00:00Z'))).toBe('A_VENIR');
  });

  it('à l’affichage, un statut enregistré périmé est corrigé', () => {
    const stored = { ...tournoi, statut: 'A_VENIR' };
    expect(withEffectiveStatus(stored, at('2026-12-05T10:00:00Z'))).toMatchObject({ statut: 'TERMINE', statutAuto: true });
    expect(withEffectiveStatus({ ...tournoi, statut: 'ANNULE' }, at('2026-12-05T10:00:00Z'))).toMatchObject({ statut: 'ANNULE', statutAuto: false });
  });
});
