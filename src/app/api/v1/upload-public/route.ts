export const runtime = 'nodejs';
export const maxDuration = 300; // 5 minutes (Vercel Pro)
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { config as envConfig } from '@/core/lib/env';
import { v2 as cloudinary } from 'cloudinary';

cloudinary.config({
  cloud_name: envConfig.cloudinaryCloudName,
  api_key: envConfig.cloudinaryApiKey,
  api_secret: envConfig.cloudinaryApiSecret,
});

/**
 * Upload public (sans compte) : utilisé uniquement par les formulaires publics
 * (adhésion, déclaration de besoin, adhésion terrain) qui n'envoient que des photos.
 * On n'accepte donc que des images, avec une taille limitée.
 */
const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15 Mo
const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
];

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file');

    if (!file || typeof file === 'string') {
      return NextResponse.json({ success: false, message: 'Aucun fichier fourni' }, { status: 400 });
    }

    if (!ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
      return NextResponse.json(
        { success: false, message: 'Type de fichier non autorisé. Seules les images (JPG, PNG, WEBP, GIF, HEIC) sont acceptées.' },
        { status: 415 }
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ success: false, message: 'Fichier trop volumineux (max 15 Mo).' }, { status: 413 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    // resource_type 'image' : Cloudinary rejette tout fichier qui n'est pas réellement une image
    const result = await new Promise<any>((resolve, reject) => {
      cloudinary.uploader.upload_stream(
        {
          resource_type: 'image',
          public_id: `public_${Date.now()}_${randomUUID().slice(0, 8)}`,
          tags: ['public', 'signalement'],
        },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      ).end(buffer);
    });

    return NextResponse.json({
      success: true,
      url: result.secure_url,
      duration: result.duration,
      bytes: result.bytes,
    });

  } catch (error: any) {
    console.error("Erreur d'upload public:", error);
    return NextResponse.json({ success: false, message: "Erreur lors de l'envoi du fichier" }, { status: 500 });
  }
}
