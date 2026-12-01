import { sign, type SignOptions } from 'jsonwebtoken';
import { config as envConfig } from '@/core/lib/env';

/**
 * Token citoyen (adhérent).
 * Il n'existe pas d'écran de connexion citoyen : le token est remis à l'adhésion,
 * puis renouvelé à chaque appel de GET /api/v1/citoyen/me (expiration glissante).
 * Un citoyen qui revient au moins une fois tous les 180 jours garde donc son accès.
 */
export const CITIZEN_TOKEN_TTL = '180d';

export function signCitizenToken(adherent: { id: string; telephone: string }): string {
  return sign(
    { id: adherent.id, role: 'CITIZEN', telephone: adherent.telephone },
    envConfig.jwtSecret,
    { expiresIn: CITIZEN_TOKEN_TTL } as SignOptions
  );
}
