import { prisma } from '@/core/lib/prisma';
import { v4 as uuidv4 } from 'uuid';
import { NotificationProviderFactory } from '../factories/notification-provider.factory';

type Providers = {
  push?: Awaited<ReturnType<typeof NotificationProviderFactory.getPushProvider>> | null;
  email?: Awaited<ReturnType<typeof NotificationProviderFactory.getEmailProvider>>;
  sms?: Awaited<ReturnType<typeof NotificationProviderFactory.getSmsProvider>>;
  whatsapp?: Awaited<ReturnType<typeof NotificationProviderFactory.getWhatsAppProvider>>;
};

/** Charge un fournisseur sans jamais faire échouer tout le lot (ex. : configuration illisible). */
async function safe<T>(label: string, load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error: any) {
    console.error(`[NotificationProcessor] Fournisseur ${label} indisponible :`, error?.message || error);
    return null;
  }
}

export class NotificationProcessor {
  /**
   * Traite les notifications prêtes : PENDING, et SCHEDULED dont l'heure est arrivée.
   * Chaque notification est « réservée » atomiquement (PROCESSING) pour éviter un double envoi
   * si deux traitements tournent en même temps (planificateur interne + appel du cron).
   */
  async processPendingNotifications(): Promise<number> {
    const now = new Date();
    const candidates = await prisma.notification.findMany({
      where: { OR: [{ status: 'PENDING' }, { status: 'SCHEDULED', scheduledAt: { lte: now } }] },
      orderBy: { createdAt: 'asc' },
      take: 10,
    });
    if (candidates.length === 0) return 0;

    // Les fournisseurs sont chargés une fois par lot, depuis la base (pas de cache entre les lots)
    const providers: Providers = {};
    const channels = new Set<string>();
    for (const n of candidates) for (const c of ((n.metadata as any)?.channels || ['IN_APP'])) channels.add(c);
    if (channels.has('PUSH')) providers.push = await safe('PUSH', () => NotificationProviderFactory.getPushProvider());
    if (channels.has('EMAIL')) providers.email = await safe('EMAIL', () => NotificationProviderFactory.getEmailProvider());
    if (channels.has('SMS')) providers.sms = await safe('SMS', () => NotificationProviderFactory.getSmsProvider());
    if (channels.has('WHATSAPP')) providers.whatsapp = await safe('WHATSAPP', () => NotificationProviderFactory.getWhatsAppProvider());

    let processed = 0;
    for (const notif of candidates) {
      const claim = await prisma.notification.updateMany({
        where: { id: notif.id, status: notif.status },
        data: { status: 'PROCESSING', processingStartedAt: new Date() },
      });
      if (claim.count === 0) continue; // déjà pris par un autre traitement
      await this.processSingleNotification(notif, providers);
      processed++;
    }
    return processed;
  }

  private async processSingleNotification(notification: any, providers: Providers) {
    try {
      const targets = await prisma.notificationTarget.findMany({ where: { notificationId: notification.id } });
      const groupIds = targets.map((t) => t.groupId);
      if (groupIds.length === 0) {
        await this.markAsSent(notification.id);
        return;
      }

      const groupMembers = await prisma.groupMember.findMany({
        where: { groupId: { in: groupIds }, removedAt: null },
        select: { memberId: true, Adherent: { select: { telephone: true, email: true } } },
      });

      const memberDataMap = new Map<string, { telephone: string | null; email: string | null }>();
      for (const gm of groupMembers) {
        if (!memberDataMap.has(gm.memberId)) {
          memberDataMap.set(gm.memberId, { telephone: gm.Adherent?.telephone || null, email: gm.Adherent?.email || null });
        }
      }
      const uniqueMemberIds = Array.from(memberDataMap.keys());
      if (uniqueMemberIds.length === 0) {
        await this.markAsSent(notification.id);
        return;
      }

      await prisma.notificationRecipient.createMany({
        data: uniqueMemberIds.map((memberId) => ({ id: `nr-${uuidv4()}`, notificationId: notification.id, memberId })),
        skipDuplicates: true,
      });
      const insertedRecipients = await prisma.notificationRecipient.findMany({ where: { notificationId: notification.id } });

      const requestedChannels: string[] = (notification.metadata as any)?.channels || ['IN_APP'];
      const preferences = await prisma.notificationPreference.findMany({
        where: { memberId: { in: uniqueMemberIds }, channel: { in: requestedChannels } },
      });
      const prefMap = new Map<string, Map<string, boolean>>();
      for (const pref of preferences) {
        if (!prefMap.has(pref.memberId)) prefMap.set(pref.memberId, new Map());
        prefMap.get(pref.memberId)!.set(pref.channel, pref.enabled);
      }

      const text = `${notification.title} : ${notification.message}`;

      for (const recipient of insertedRecipients) {
        const memberPrefs = prefMap.get(recipient.memberId);
        const memberData = memberDataMap.get(recipient.memberId);

        for (const channel of requestedChannels) {
          const wantsChannel = memberPrefs?.has(channel) ? memberPrefs.get(channel) : true;
          if (!wantsChannel) continue;

          let ok = false;
          let errorMessage: string | null = null;

          if (channel === 'IN_APP') {
            ok = true;
          } else if (channel === 'PUSH') {
            if (!providers.push) errorMessage = 'Push indisponible';
            else ok = await providers.push.sendPushToMember(recipient.memberId, { title: notification.title, body: notification.message });
          } else if (channel === 'EMAIL') {
            if (!providers.email) errorMessage = 'Aucun serveur SMTP configuré';
            else if (!memberData?.email) errorMessage = "L'adhérent n'a pas d'adresse email";
            else {
              ok = await providers.email.sendEmail(memberData.email, notification.title, notification.message);
              if (!ok) errorMessage = providers.email.lastError || "Échec de l'envoi de l'email";
            }
          } else if (channel === 'SMS') {
            if (!providers.sms) errorMessage = 'Aucun fournisseur SMS actif';
            else if (!memberData?.telephone) errorMessage = "L'adhérent n'a pas de numéro";
            else {
              ok = await providers.sms.sendSms(memberData.telephone, text);
              if (!ok) errorMessage = providers.sms.lastError || "Échec de l'envoi du SMS";
            }
          } else if (channel === 'WHATSAPP') {
            if (!providers.whatsapp) errorMessage = 'WhatsApp non configuré';
            else if (!memberData?.telephone) errorMessage = "L'adhérent n'a pas de numéro";
            else {
              ok = await providers.whatsapp.sendMessage(memberData.telephone, text);
              if (!ok) errorMessage = providers.whatsapp.lastError || "Échec de l'envoi WhatsApp";
            }
          } else {
            errorMessage = `Canal inconnu : ${channel}`;
          }

          await prisma.notificationDelivery.upsert({
            where: { notificationRecipientId_channel: { notificationRecipientId: recipient.id, channel } },
            create: {
              id: `nd-${uuidv4()}`,
              notificationRecipientId: recipient.id,
              channel,
              status: ok ? 'DELIVERED' : 'FAILED',
              deliveredAt: ok ? new Date() : null,
              failedAt: ok ? null : new Date(),
              attemptCount: 1,
              errorMessage: errorMessage?.slice(0, 500) ?? null,
              updatedAt: new Date(),
            },
            update: {
              status: ok ? 'DELIVERED' : 'FAILED',
              deliveredAt: ok ? new Date() : null,
              failedAt: ok ? null : new Date(),
              attemptCount: { increment: 1 },
              errorMessage: errorMessage?.slice(0, 500) ?? null,
              updatedAt: new Date(),
            },
          });
        }
      }

      await this.markAsSent(notification.id);
    } catch (error) {
      console.error(`Error processing notification ${notification.id}`, error);
      await prisma.notification.update({ where: { id: notification.id }, data: { status: 'FAILED', updatedAt: new Date() } });
    }
  }

  private async markAsSent(notificationId: string) {
    await prisma.notification.update({
      where: { id: notificationId },
      data: { status: 'SENT', sentAt: new Date(), completedAt: new Date(), updatedAt: new Date() },
    });
  }
}
