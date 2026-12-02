import { NextResponse } from 'next/server';
import { NotificationService } from '@/features/notifications/services/notification.service';
import { requirePermission } from '@/core/security/permission.guard';
import { isRealDate, invalidDateMessage } from '@/core/lib/strict-date';

const notificationService = new NotificationService();
const DEFAULT_ORG_ID = 'DEFAULT_ORG'; 

async function handleGET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const organizationId = searchParams.get('organizationId') || DEFAULT_ORG_ID;

    const notifications = await notificationService.getNotifications(organizationId);
    
    return NextResponse.json({
      success: true,
      data: notifications
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message || 'Erreur lors de la récupération des notifications' },
      { status: 500 }
    );
  }
}

async function handlePOST(request: Request) {
  try {
    const body = await request.json();
    const organizationId = body.organizationId || DEFAULT_ORG_ID;

    if (!body.title || !body.message || !body.groupIds || !Array.isArray(body.groupIds)) {
      return NextResponse.json(
        { success: false, message: 'Le titre, le message et les groupes cibles sont requis' },
        { status: 400 }
      );
    }

    // Par défaut, on utilise le canal IN_APP pour le MVP si non précisé
    // Canaux autorisés uniquement (IN_APP toujours inclus)
    const ALLOWED_CHANNELS = ['IN_APP', 'PUSH', 'EMAIL', 'SMS', 'WHATSAPP'];
    const requested: string[] = Array.isArray(body.channels) ? body.channels.map((c: any) => String(c).toUpperCase()) : [];
    const channels = Array.from(new Set(['IN_APP', ...requested.filter((c) => ALLOWED_CHANNELS.includes(c))]));

    if (body.scheduledAt && !isRealDate(body.scheduledAt)) {
      return NextResponse.json({ success: false, message: invalidDateMessage(body.scheduledAt, "Date d'envoi programmée") }, { status: 400 });
    }

    const notification = await notificationService.createNotification(organizationId, {
      title: body.title,
      message: body.message,
      groupIds: body.groupIds,
      channels,
      scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : undefined,
      createdBy: body.createdBy || 'SYSTEM'
    });
    
    return NextResponse.json({
      success: true,
      data: notification,
      message: 'Notification créée et traitée avec succès'
    }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message || 'Erreur lors de la création de la notification' },
      { status: 500 }
    );
  }
}

// Envoi de notifications (SMS / WhatsApp payants) : réservé aux admins habilités
export const GET = requirePermission('notifications.read', handleGET);
export const POST = requirePermission('notifications.create', handlePOST);
