export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
import { NextResponse } from 'next/server';
import { config as envConfig } from '@/core/lib/env';
import { prisma } from '../../../../../core/lib/prisma';
import { verify } from 'jsonwebtoken';
import { AuditService } from '@/features/finance/services/audit.service';

/**
 * Console Super Admin (/maintenance_sat) : paramètres système (table Settings).
 *
 * Sécurité :
 * - jeton de la console uniquement (role SUPER_ADMIN) ET compte encore actif en base ;
 * - les valeurs sensibles ne sont JAMAIS renvoyées au navigateur (seulement « enregistrée : oui ») ;
 * - une valeur sensible laissée vide à l'enregistrement conserve l'ancienne ;
 * - chaque modification est journalisée (noms des clés, jamais les valeurs).
 */

const KEY_FORMAT = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const MAX_VALUE_LENGTH = 5000;

/** Clé dont la valeur ne doit jamais quitter le serveur. Le préfixe SECRET_ seul ne suffit pas (ex. nom du cloud). */
function isSensitiveKey(key: string): boolean {
  const name = key.replace(/^SECRET_/i, '');
  return /password|passwd|secret|token|api_?key|private|credential/i.test(name);
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function requireSuperAdmin(req: Request): Promise<{ id: string; email: string; name: string }> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) throw new HttpError(401, 'Non authentifié');
  let decoded: any;
  try {
    decoded = verify(authHeader.slice(7), envConfig.jwtSecret);
  } catch {
    throw new HttpError(401, 'Session expirée, reconnectez-vous');
  }
  if (decoded?.role !== 'SUPER_ADMIN' || !decoded?.id) throw new HttpError(403, 'Accès réservé au super administrateur');
  const user = await prisma.adminUser.findUnique({ where: { id: decoded.id } });
  if (!user || user.role !== 'SUPER_ADMIN' || user.actif === false) {
    throw new HttpError(403, 'Compte super administrateur introuvable ou désactivé');
  }
  return { id: user.id, email: user.email, name: user.name };
}

function errorResponse(error: unknown) {
  if (error instanceof HttpError) {
    return NextResponse.json({ success: false, message: error.message }, { status: error.status });
  }
  console.error('[maintenance_sat/config]', (error as any)?.message || error);
  return NextResponse.json({ success: false, message: 'Erreur serveur' }, { status: 500 });
}

function clientIp(req: Request) {
  return (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || undefined;
}

export async function GET(req: Request) {
  try {
    await requireSuperAdmin(req);
    const settings = await prisma.settings.findMany({ orderBy: { key: 'asc' } });

    const data: Record<string, string> = {};
    const secretKeys: string[] = [];
    for (const s of settings) {
      if (isSensitiveKey(s.key)) {
        secretKeys.push(s.key);
        data[s.key] = ''; // jamais la valeur
      } else {
        data[s.key] = s.value;
      }
    }

    // Points de vigilance calculés côté serveur (sans exposer de valeur)
    const warnings: string[] = [];
    const cloudKey = settings.find((s) => s.key === 'SECRET_CLOUDINARY_API_KEY')?.value || '';
    if (cloudKey.includes('@')) {
      warnings.push("Le champ « API Key » Cloudinary contient une adresse e-mail, pas un identifiant API.");
    }
    const passwordKeys = settings.filter((s) => /password|passwd/i.test(s.key)).map((s) => s.key);
    if (passwordKeys.length) {
      warnings.push(`Un mot de passe est stocké dans les paramètres (${passwordKeys.join(', ')}) : à supprimer s'il n'est pas utilisé.`);
    }
    const cryptoKeyDefault = !process.env.CRYPTO_SECRET_KEY;
    if (cryptoKeyDefault) {
      warnings.push('CRYPTO_SECRET_KEY n’est pas définie sur le serveur : les clés des fournisseurs sont chiffrées avec la clé par défaut.');
    }

    const providers = await prisma.externalService
      .findMany({ where: { provider: { in: ['SMTP', 'MOCK_SMS', 'ORANGE_SMS', 'CUSTOM_SMS', 'WHATSAPP'] } }, select: { provider: true, isActive: true } })
      .catch(() => []);

    const status = {
      cloudinaryServer: !!(envConfig.cloudinaryCloudName && envConfig.cloudinaryApiKey && envConfig.cloudinaryApiSecret),
      cloudNameServer: envConfig.cloudinaryCloudName || '',
      cryptoKeyDefault,
      providers: {
        smtp: providers.some((p) => p.provider === 'SMTP' && p.isActive),
        sms: (providers.find((p) => ['ORANGE_SMS', 'CUSTOM_SMS', 'MOCK_SMS'].includes(p.provider) && p.isActive)?.provider) || null,
        whatsapp: providers.some((p) => p.provider === 'WHATSAPP' && p.isActive),
      },
    };

    return NextResponse.json({ success: true, data, secretKeys, warnings, status });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const me = await requireSuperAdmin(req);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, message: 'Requête invalide' }, { status: 400 });
    }

    const before = await prisma.settings.findUnique({ where: { key: 'MAINTENANCE_MODE' } });
    const changed: string[] = [];
    for (const key of Object.keys(body)) {
      const raw = body[key];
      if (!['string', 'boolean', 'number'].includes(typeof raw)) continue;
      if (!KEY_FORMAT.test(key)) {
        return NextResponse.json({ success: false, message: `Nom de clé invalide : ${key.slice(0, 64)}` }, { status: 400 });
      }
      const value = String(raw);
      if (value.length > MAX_VALUE_LENGTH) {
        return NextResponse.json({ success: false, message: `Valeur trop longue pour ${key}` }, { status: 400 });
      }
      // Valeur sensible laissée vide : on conserve l'ancienne (elle n'est jamais renvoyée au navigateur)
      if (isSensitiveKey(key) && value.trim() === '') continue;

      const existing = await prisma.settings.findUnique({ where: { key } });
      if (existing && existing.value === value) continue;
      await prisma.settings.upsert({ where: { key }, update: { value }, create: { key, value } });
      changed.push(key);
    }

    if (changed.length) {
      const maintenanceChanged = changed.includes('MAINTENANCE_MODE');
      const now = String(body.MAINTENANCE_MODE) === 'true';
      await AuditService.log({
        actorId: me.id,
        action: maintenanceChanged && changed.length === 1
          ? (now ? 'MAINTENANCE_MODE_ENABLED' : 'MAINTENANCE_MODE_DISABLED')
          : 'SYSTEM_CONFIG_UPDATED',
        category: 'SECURITY',
        severity: maintenanceChanged ? 'CRITICAL' : 'HIGH',
        entityType: 'Settings',
        entityId: changed.length === 1 ? changed[0] : 'multiple',
        metadata: {
          keys: changed, // noms seulement, jamais les valeurs
          ...(maintenanceChanged ? { maintenance: { before: before?.value === 'true', after: now } } : {}),
          source: 'console super admin',
        },
        ipAddress: clientIp(req),
      }).catch(() => null);
    }

    return NextResponse.json({
      success: true,
      message: changed.length ? 'Configuration enregistrée' : 'Aucune modification',
      changed,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(req: Request) {
  try {
    const me = await requireSuperAdmin(req);
    const key = new URL(req.url).searchParams.get('key') || '';
    if (!KEY_FORMAT.test(key)) {
      return NextResponse.json({ success: false, message: 'Nom de clé invalide' }, { status: 400 });
    }
    if (key === 'MAINTENANCE_MODE') {
      return NextResponse.json({ success: false, message: 'Le mode maintenance se désactive, il ne se supprime pas' }, { status: 400 });
    }
    const result = await prisma.settings.deleteMany({ where: { key } });
    if (result.count) {
      await AuditService.log({
        actorId: me.id,
        action: 'SYSTEM_CONFIG_KEY_DELETED',
        category: 'SECURITY',
        severity: 'CRITICAL',
        entityType: 'Settings',
        entityId: key,
        metadata: { key, source: 'console super admin' },
        ipAddress: clientIp(req),
      }).catch(() => null);
    }
    return NextResponse.json({ success: true, message: result.count ? 'Clé supprimée' : 'Clé déjà absente' });
  } catch (error) {
    return errorResponse(error);
  }
}
