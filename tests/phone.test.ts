import { toLocalSenegalPhone } from '../src/core/lib/phone';
import { validateInput, SuperAdminTerrainLoginSchema, AgentTerrainSchema } from '../src/core/lib/validation';

describe('toLocalSenegalPhone : numéros saisis de toutes les façons', () => {
  const cas: Array<[string, string]> = [
    ['771719013', '771719013'],
    ['+221771719013', '771719013'],
    ['+221 77 171 90 13', '771719013'],
    ['00221771719013', '771719013'],
    ['221-77-171-90-13', '771719013'],
    ['77.171.90.13', '771719013'],
    ['(+221) 77 171 90 13', '771719013'],
    ['+221 +221771719013', '771719013'], // indicatif tapé alors que le champ l'affiche déjà
    ['0771719013', '771719013'],
  ];
  it.each(cas)('%s → %s', (saisie, attendu) => {
    expect(toLocalSenegalPhone(saisie)).toBe(attendu);
  });
});

describe('Schémas terrain : le numéro est toléré puis ramené à 9 chiffres', () => {
  it('connexion admin terrain avec +221 devant', () => {
    const r: any = validateInput(SuperAdminTerrainLoginSchema, { telephone: '+221771719013', password: 'x' });
    expect(r.success).toBe(true);
    expect(r.data.telephone).toBe('771719013');
  });
  it('création d\'agent avec 00221 et des espaces', () => {
    const r: any = validateInput(AgentTerrainSchema, { prenom: 'A', nom: 'B', telephone: '00221 78 123 45 67', password: 'secret1' });
    expect(r.success).toBe(true);
  });
  it('refuse toujours un vrai mauvais numéro', () => {
    const r: any = validateInput(SuperAdminTerrainLoginSchema, { telephone: '+221 12345', password: 'x' });
    expect(r.success).toBe(false);
  });
});
