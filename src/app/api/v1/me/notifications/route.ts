import { NextResponse } from 'next/server';
import { NotificationService } from '@/features/notifications/services/notification.service';
import { getRequestIdentity } from '@/core/security/request-identity';

const notificationService = new NotificationService();

export async function GET(request: Request) {
  try {
    const me = getRequestIdentity(request);
    if (!me.isAuthenticated) {
      return NextResponse.json({ success: false, message: 'Non autorisé' }, { status: 401 });
    }

    // Un adhérent / agent ne voit QUE ses propres notifications (identité issue du token).
    // Seul un administrateur peut consulter celles d'un autre membre via ?memberId=
    const { searchParams } = new URL(request.url);
    const memberId = me.isAdmin ? (searchParams.get('memberId') || me.id!) : me.id!;

    const notifications = await notificationService.getMyNotifications(memberId);
    const unreadCount = await notificationService.getUnreadCount(memberId);

    return NextResponse.json({
      success: true,
      data: {
        notifications,
        unreadCount
      }
    });
  } catch (error: any) {
    console.error('GET /me/notifications error:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de la récupération des notifications' },
      { status: 500 }
    );
  }
}
