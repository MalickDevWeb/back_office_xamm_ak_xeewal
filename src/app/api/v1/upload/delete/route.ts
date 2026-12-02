export const runtime = 'nodejs';
import { NextRequest, NextResponse } from 'next/server';
import { v2 as cloudinary } from 'cloudinary';
import { config as envConfig } from '@/core/lib/env';
import { getRequestIdentity } from '@/core/security/request-identity';

cloudinary.config({
  cloud_name: envConfig.cloudinaryCloudName,
  api_key: envConfig.cloudinaryApiKey,
  api_secret: envConfig.cloudinaryApiSecret,
});

/**
 * Supprime des fichiers envoyés par un formulaire admin dont l'enregistrement a échoué
 * (ou qui a été annulé), pour ne pas laisser de fichiers orphelins sur Cloudinary
 * — en particulier des pièces d'identité.
 *
 * Garde-fous : admin authentifié uniquement (le middleware refuse les autres profils),
 * fichiers de NOTRE compte Cloudinary et uniquement dans les dossiers des formulaires admin.
 */
const ADMIN_FOLDERS = ['jamm-ak-xeewal', 'jamm_activites'];
const MAX_FILES = 20;

function parseCloudinaryUrl(url: string): { publicId: string; resourceType: 'image' | 'video' | 'raw' } | null {
  const cloud = envConfig.cloudinaryCloudName;
  const re = new RegExp(`^https://res\\.cloudinary\\.com/${cloud}/(image|video|raw)/upload/(?:[^/]+,[^/]*/)?(?:v\\d+/)?(.+)$`);
  const m = String(url || '').split('?')[0].match(re);
  if (!m) return null;
  const resourceType = m[1] as 'image' | 'video' | 'raw';
  const path = decodeURIComponent(m[2]);
  const folder = path.split('/')[0];
  if (!ADMIN_FOLDERS.includes(folder) || path.includes('..')) return null;
  // Les fichiers « raw » gardent leur extension dans le public_id
  const publicId = resourceType === 'raw' ? path : path.replace(/\.[^/.]+$/, '');
  return { publicId, resourceType };
}

export async function POST(req: NextRequest) {
  const me = getRequestIdentity(req);
  if (!me.isAdmin) {
    return NextResponse.json({ success: false, message: 'Réservé aux administrateurs' }, { status: 403 });
  }

  let urls: unknown;
  try {
    ({ urls } = await req.json());
  } catch {
    return NextResponse.json({ success: false, message: 'Corps de requête invalide' }, { status: 400 });
  }
  if (!Array.isArray(urls) || urls.length === 0 || urls.length > MAX_FILES) {
    return NextResponse.json({ success: false, message: `Liste « urls » requise (1 à ${MAX_FILES})` }, { status: 400 });
  }

  const results = await Promise.all(
    urls.map(async (url) => {
      const parsed = parseCloudinaryUrl(String(url));
      if (!parsed) return { url, deleted: false, reason: 'URL non autorisée' };
      try {
        const res = await cloudinary.uploader.destroy(parsed.publicId, { resource_type: parsed.resourceType, invalidate: true });
        return { url, deleted: res?.result === 'ok' || res?.result === 'not found' };
      } catch (error: any) {
        return { url, deleted: false, reason: error?.message || 'Erreur Cloudinary' };
      }
    })
  );

  return NextResponse.json({ success: results.every((r) => r.deleted), results });
}
