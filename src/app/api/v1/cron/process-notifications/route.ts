import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { NotificationProcessor } from '@/features/notifications/workers/notification-processor';

export const runtime = 'nodejs';

function isValidCronToken(token: string | null | undefined, secret: string): boolean {
  if (!token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  try {
    // Pas de valeur par défaut : sans CRON_SECRET configuré, le cron est désactivé
    const CRON_SECRET = process.env.CRON_SECRET?.trim();
    if (!CRON_SECRET || CRON_SECRET.length < 16) {
      return NextResponse.json(
        { success: false, message: 'Cron désactivé : CRON_SECRET non configuré (16 caractères minimum)' },
        { status: 503 }
      );
    }

    const { searchParams } = new URL(request.url);
    const token = request.headers.get('Authorization')?.replace('Bearer ', '') || searchParams.get('token');

    if (!isValidCronToken(token, CRON_SECRET)) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const processor = new NotificationProcessor();
    const count = await processor.processPendingNotifications();
    
    return NextResponse.json({
      success: true,
      message: `Cron executed. Processed ${count} pending notification(s).`
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message || 'Erreur lors de l\'exécution du cron' },
      { status: 500 }
    );
  }
}
