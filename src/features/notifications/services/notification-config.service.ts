import { prisma } from '@/core/lib/prisma';
import { CryptoUtil } from '@/core/utils/crypto.util';

/**
 * Configuration des fournisseurs d'envoi (email, SMS, WhatsApp), stockée dans la table existante
 * ExternalService (aucune modification du schéma de base de données).
 *
 * Format de ExternalService.config :
 *   { v: 1, enc: "<iv:tag:données chiffrées AES-256-GCM>", public: { …champs non secrets… } }
 * Les secrets ne sont jamais renvoyés au navigateur. Lus à chaque envoi : aucun redémarrage nécessaire.
 */
export type NotificationProviderId = 'SMTP' | 'MOCK_SMS' | 'ORANGE_SMS' | 'CUSTOM_SMS' | 'WHATSAPP';

type FieldSpec = { public: string[]; secret: string[]; required: string[] };

export const PROVIDER_SPECS: Record<NotificationProviderId, FieldSpec> = {
  SMTP: { public: ['host', 'port', 'secure', 'user', 'from'], secret: ['pass'], required: ['host', 'port', 'from'] },
  MOCK_SMS: { public: ['senderId'], secret: [], required: [] },
  ORANGE_SMS: { public: ['senderId', 'senderName', 'apiBaseUrl'], secret: ['apiKey'], required: ['senderId', 'apiKey'] },
  CUSTOM_SMS: { public: ['endpoint', 'senderId'], secret: ['apiKey'], required: ['endpoint'] },
  WHATSAPP: {
    public: ['phoneNumberId', 'businessAccountId', 'templateName', 'templateLanguage', 'apiVersion', 'apiBaseUrl'],
    secret: ['accessToken'],
    required: ['phoneNumberId', 'accessToken'],
  },
};

export const SMS_PROVIDERS: NotificationProviderId[] = ['MOCK_SMS', 'ORANGE_SMS', 'CUSTOM_SMS'];

export function isNotificationProvider(p: unknown): p is NotificationProviderId {
  return typeof p === 'string' && p in PROVIDER_SPECS;
}

const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : v);
const isEmpty = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

function readStored(raw: any): { secrets: Record<string, any>; pub: Record<string, any> } {
  if (raw && typeof raw === 'object' && typeof raw.enc === 'string') {
    return { secrets: CryptoUtil.decryptConfig(raw.enc) || {}, pub: raw.public || {} };
  }
  // Ancien format éventuel : chaîne chiffrée seule
  if (typeof raw === 'string' && raw.split(':').length === 3) {
    return { secrets: CryptoUtil.decryptConfig(raw) || {}, pub: {} };
  }
  return { secrets: {}, pub: {} };
}

export class NotificationConfigService {
  /** Liste pour l'écran d'administration : jamais de secret, seulement « enregistré oui/non ». */
  static async list() {
    const rows = await prisma.externalService.findMany({ where: { provider: { in: Object.keys(PROVIDER_SPECS) } } });
    return rows.map((row) => {
      const spec = PROVIDER_SPECS[row.provider as NotificationProviderId];
      const { secrets, pub } = readStored(row.config);
      const secretsSet: Record<string, boolean> = {};
      for (const key of spec.secret) secretsSet[key] = !isEmpty(secrets[key]);
      const publicConfig: Record<string, any> = {};
      for (const key of spec.public) if (pub[key] !== undefined) publicConfig[key] = pub[key];
      return { provider: row.provider, isActive: row.isActive, publicConfig, secretsSet, updatedAt: row.updatedAt, updatedBy: row.updatedBy };
    });
  }

  /** Configuration complète déchiffrée d'un fournisseur ACTIF (utilisée à l'envoi), sinon null. */
  static async getActiveConfig(provider: NotificationProviderId): Promise<Record<string, any> | null> {
    const row = await prisma.externalService.findUnique({ where: { provider } });
    if (!row || !row.isActive) return null;
    const { secrets, pub } = readStored(row.config);
    return { ...pub, ...secrets };
  }

  /** Fournisseur SMS actif (un seul à la fois), ou null. */
  static async getActiveSmsProvider(): Promise<{ provider: NotificationProviderId; config: Record<string, any> } | null> {
    const row = await prisma.externalService.findFirst({ where: { provider: { in: SMS_PROVIDERS }, isActive: true }, orderBy: { updatedAt: 'desc' } });
    if (!row) return null;
    const { secrets, pub } = readStored(row.config);
    return { provider: row.provider as NotificationProviderId, config: { ...pub, ...secrets } };
  }

  /**
   * Enregistre la configuration. Un secret laissé vide conserve la valeur déjà enregistrée.
   * Retourne une erreur lisible si un champ obligatoire manque.
   */
  static async save(provider: NotificationProviderId, input: Record<string, any>, isActive: boolean, actorId?: string | null) {
    const spec = PROVIDER_SPECS[provider];
    const existing = await prisma.externalService.findUnique({ where: { provider } });
    const previous = existing ? readStored(existing.config) : { secrets: {}, pub: {} };

    const pub: Record<string, any> = {};
    for (const key of spec.public) {
      const v = clean(input?.[key]);
      if (!isEmpty(v)) pub[key] = key === 'port' ? Number(v) : key === 'secure' ? v === true || v === 'true' : v;
    }
    const secrets: Record<string, any> = {};
    for (const key of spec.secret) {
      const v = clean(input?.[key]);
      secrets[key] = isEmpty(v) ? previous.secrets[key] : v;
    }

    const merged = { ...pub, ...secrets };
    const missing = spec.required.filter((k) => isEmpty(merged[k]));
    if (isActive && missing.length) {
      return { ok: false as const, message: `Champs obligatoires manquants : ${missing.join(', ')}` };
    }
    if (provider === 'SMTP' && pub.port && (!Number.isInteger(pub.port) || pub.port < 1 || pub.port > 65535)) {
      return { ok: false as const, message: 'Port SMTP invalide' };
    }
    if (provider === 'CUSTOM_SMS' && pub.endpoint && !/^https?:\/\//i.test(pub.endpoint)) {
      return { ok: false as const, message: "L'URL de l'API SMS doit commencer par http:// ou https://" };
    }

    const config = { v: 1, enc: CryptoUtil.encryptConfig(secrets), public: pub };
    await prisma.$transaction(async (tx) => {
      // Un seul fournisseur SMS actif à la fois
      if (isActive && SMS_PROVIDERS.includes(provider)) {
        await tx.externalService.updateMany({ where: { provider: { in: SMS_PROVIDERS.filter((p) => p !== provider) } }, data: { isActive: false } });
      }
      await tx.externalService.upsert({
        where: { provider },
        create: { provider, isActive, config, updatedBy: actorId || null },
        update: { isActive, config, updatedBy: actorId || null },
      });
    });
    return { ok: true as const };
  }
}
