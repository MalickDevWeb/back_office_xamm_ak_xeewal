import { IEmailProvider, ISmsProvider, IPushProvider } from '@/core/interfaces/notification-providers.interface';
import { SmtpProvider } from '../providers/email/smtp.provider';
import { MockSmsProvider } from '../providers/sms/mock-sms.provider';
import { OrangeSmsProvider } from '../providers/sms/orange-sms.provider';
import { CustomSmsProvider } from '../providers/sms/custom-sms.provider';
import { WhatsAppProvider } from '../providers/whatsapp/whatsapp.provider';
import { PushService } from '../services/push.service';
import { NotificationConfigService } from '../services/notification-config.service';

/**
 * Fabrique des fournisseurs d'envoi. La configuration est lue en base (table ExternalService)
 * à chaque lot de notifications : une nouvelle clé saisie dans « API & Providers » est prise
 * en compte immédiatement, sans redéploiement ni redémarrage.
 */
export class NotificationProviderFactory {
  /** Fournisseur d'email (SMTP) actif, ou null s'il n'est pas configuré. */
  static async getEmailProvider(): Promise<(IEmailProvider & { lastError?: string | null }) | null> {
    const config = await NotificationConfigService.getActiveConfig('SMTP');
    if (!config || !config.host) return null;
    return new SmtpProvider(config as any);
  }

  /** Fournisseur SMS actif (Orange, API personnalisée ou simulation), ou null s'il n'y en a aucun. */
  static async getSmsProvider(): Promise<(ISmsProvider & { lastError?: string | null }) | null> {
    const active = await NotificationConfigService.getActiveSmsProvider();
    if (!active) return null;
    switch (active.provider) {
      case 'ORANGE_SMS': return new OrangeSmsProvider(active.config as any);
      case 'CUSTOM_SMS': return new CustomSmsProvider(active.config as any);
      case 'MOCK_SMS': return new MockSmsProvider(active.config);
      default: return null;
    }
  }

  /** Fournisseur WhatsApp Cloud API actif, ou null. */
  static async getWhatsAppProvider(): Promise<WhatsAppProvider | null> {
    const config = await NotificationConfigService.getActiveConfig('WHATSAPP');
    if (!config) return null;
    return new WhatsAppProvider(config as any);
  }

  /** Fournisseur Web Push (clés VAPID lues dans l'environnement). */
  static async getPushProvider(): Promise<IPushProvider> {
    return new PushService();
  }
}
