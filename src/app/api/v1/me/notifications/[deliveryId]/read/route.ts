import { NextResponse } from 'next/server';
import { NotificationService } from '@/features/notifications/services/notification.service';
import { getRequestIdentity } from '@/core/security/request-identity';
import { prisma } from '@/core/lib/prisma';

const notificationService = new NotificationService();

export async function PATCH(
  request: Request,
  { params }: { params: { deliveryId: string } }
) {
  try {
    const me = getRequestIdentity(request);
    if (!me.isAuthenticated) {
      return NextResponse.json({ success: false, message: 'Non autorisé' }, { status: 401 });
    }

    const deliveryId = params.deliveryId;
    if (!deliveryId) {
      return NextResponse.json(
        { success: false, message: 'Le paramètre deliveryId est requis' },
        { status: 400 }
      );
    }

    // Vérifier que la notification appartient bien à l'appelant (sauf administrateur)
    const delivery = await prisma.notificationDelivery.findUnique({
      where: { id: deliveryId },
      select: { NotificationRecipient: { select: { memberId: true } } },
    });
    if (!delivery || (!me.isAdmin && delivery.NotificationRecipient?.memberId !== me.id)) {
      return NextResponse.json({ success: false, message: 'Notification introuvable' }, { status: 404 });
    }

    const updatedDelivery = await notificationService.markAsRead(deliveryId);

    return NextResponse.json({
      success: true,
      message: 'Notification marquée comme lue',
      data: updatedDelivery
    });
  } catch (error: any) {
    console.error('PATCH /me/notifications/read error:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de la mise à jour de la notification' },
      { status: 500 }
    );
  }
}
