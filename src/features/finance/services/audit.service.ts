import { prisma } from '../../../core/lib/prisma';
import { splitFullName } from '../../../core/lib/auth-actor';

interface AuditLogInput {
  organizationId?: string;
  actorId: string;
  actorName?: string;
  actorPrenom?: string;
  actorNom?: string;
  actorEmail?: string;
  actorProfile?: string;
  actorPhone?: string;
  action: string;
  category?: string;
  severity?: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}

const MASK = '[MASKED_SECRET]';
const SECRET_KEY = /secret|password|passwd|token|api_?key|private|credential/i;

/** Masque récursivement les valeurs dont la clé ressemble à un secret. */
function maskSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskSecrets);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, SECRET_KEY.test(k) ? MASK : maskSecrets(v)])
    );
  }
  return value;
}

/** Catégorie déduite de l'action quand l'appelant ne la fournit pas. */
function classifyCategory(action: string): string {
  const a = action.toUpperCase();
  if (/PERMISSION|ROLE|PROFILE|PASSWORD|LOGIN|LOGOUT|TOKEN|USER_|SECURITY/.test(a)) return 'SECURITY';
  if (/EXPENSE|PAYMENT|CONTRIBUTION|REFUND|PROVIDER|FINANCE|ACCOUNT|TRANSACTION/.test(a)) return 'FINANCE';
  if (/ADHERENT|MEMBER|GROUP/.test(a)) return 'MEMBERS';
  return 'SYSTEM';
}

/** Gravité déduite de l'action quand l'appelant ne la fournit pas. */
function classifySeverity(action: string, category: string): string {
  const a = action.toUpperCase();
  if (/DELETE|PERMISSION|ROLE|REFUND/.test(a)) return 'CRITICAL';
  if (category === 'FINANCE' && /APPROVE|PAY|CONFIRM|CANCEL|REJECT|CONFIGURE|ENABLE|DISABLE/.test(a)) return 'CRITICAL';
  if (/UPDATE|CHANGE|CREATE|DISABLE|ENABLE/.test(a)) return 'HIGH';
  return 'INFO';
}

export class AuditService {
  /**
   * Enregistre une action sensible dans le journal d'audit de gestion.
   * - Les simples adhérents (citoyens) ne sont jamais journalisés ici : retourne null.
   * - Les coordonnées de l'administrateur sont complétées depuis la base.
   * - Catégorie et gravité sont déduites de l'action si elles ne sont pas fournies.
   * - Les secrets présents dans metadata sont masqués.
   */
  static async log(input: AuditLogInput) {
    const actorRef = input.actorId || '';

    // Identifier l'administrateur (par id ou par email)
    let admin: any = null;
    if (actorRef) {
      admin = await prisma.adminUser.findFirst({
        where: actorRef.includes('@') ? { email: actorRef } : { id: actorRef },
        include: { profile: true },
      }).catch(() => null);
    }

    // Un simple adhérent n'a pas sa place dans le journal d'audit de gestion
    if (!admin && actorRef && !actorRef.includes('@')) {
      const adherent = await prisma.adherent.findUnique({ where: { id: actorRef }, select: { id: true } }).catch(() => null);
      if (adherent) return null;
    }

    const names = admin ? splitFullName(admin.name) : null;
    const category = input.category || classifyCategory(input.action);
    const severity = input.severity || classifySeverity(input.action, category);

    return prisma.auditLog.create({
      data: {
        organizationId: input.organizationId,
        actorId: admin?.id ?? input.actorId,
        actorName: input.actorName ?? admin?.name,
        actorPrenom: input.actorPrenom ?? names?.prenom,
        actorNom: input.actorNom ?? names?.nom,
        actorEmail: input.actorEmail ?? admin?.email,
        actorProfile: input.actorProfile ?? admin?.profile?.name ?? (admin ? (admin.role === 'SUPER_ADMIN' ? 'Super Administrateur' : 'Administrateur') : undefined),
        actorPhone: input.actorPhone ?? admin?.telephone ?? undefined,
        actorRole: admin?.role,
        action: input.action,
        category,
        severity,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: input.metadata
          ? (maskSecrets(input.metadata) as import('@prisma/client').Prisma.InputJsonValue)
          : undefined,
        ipAddress: input.ipAddress,
      },
    });
  }
}
