import { POST } from '../src/app/api/v1/besoins/route';
import { POST as postAdherent } from '../src/app/api/v1/adherents/route';
import { prisma } from '../src/core/lib/prisma';

describe('POST endpoints field mapping', () => {

  afterAll(async () => {
    await prisma.besoin.deleteMany({ where: { contact: '779912345' } });
    await prisma.besoin.deleteMany({ where: { contact: '778999000' } });
    await prisma.adherent.deleteMany({ where: { telephone: '779912345' } });
    await prisma.adherent.deleteMany({ where: { telephone: '778999000' } });
  });

  describe('POST /api/v1/besoins', () => {
    it('should create a besoin with mapped vocalUrl from media_url (201)', async () => {
      const req = {
        json: async () => ({
          contact: '779912345',
          description: 'Test besoin field mapping',
          media_url: 'https://example.com/audio.mp3',
          quartier: 'Nguinth',
          categorie: 'Transport',
          urgence: 'HAUTE'
        })
      } as any;

      const res = await POST(req);
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.urgence).toBe('HAUTE');
      expect(json.data.vocalUrl).toBe('https://example.com/audio.mp3');
    });

    it('should return 400 when required fields are missing', async () => {
      const req = {
        json: async () => ({
          contact: '779912345'
          // missing description and quartier
        })
      } as any;

      const res = await POST(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
    });
  });

  describe('POST /api/v1/adherents', () => {
    it('should create an adherent with quartier field (201)', async () => {
      const req = {
        json: async () => ({
          telephone: '779912345',
          nom: 'Test',
          prenom: 'User',
          quartier: 'Som',
          profession: 'Enseignant',
          statut: 'ACTIF'
        })
      } as any;

      const res = await postAdherent(req);
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.quartier).toBe('Som');
    });

    it('should map pole -> profession and motivation -> competences (formulaire Adhérer)', async () => {
      const req = {
        json: async () => ({
          prenom: 'Alias',
          nom: 'AliasTest',
          telephone: '778999000',
          profession: '',
          quartier: 'Nguinth',
          pole: 'Economie',
          motivation: 'Très motivé'
        })
      } as any;

      const res = await postAdherent(req);
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.telephone).toBe('778999000');
      expect(json.data.nom).toBe('AliasTest');
      expect(json.data.profession).toBe('Economie');
      expect(json.data.competences).toBe('Très motivé');
    });
  });
});
