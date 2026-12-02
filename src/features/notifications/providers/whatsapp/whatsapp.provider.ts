import { toInternationalDigits } from '../phone.util';

/**
 * WhatsApp Cloud API (Meta).
 *
 * Configuration (page « API & Providers ») :
 * - accessToken    : jeton d'accès (de préférence un jeton « utilisateur système » permanent)
 * - phoneNumberId  : ID du numéro de téléphone WhatsApp Business
 * - templateName   : (optionnel) modèle de message approuvé par Meta. Sans modèle, WhatsApp n'accepte un
 *                    message libre que si la personne vous a écrit dans les dernières 24 h.
 *                    Le modèle doit avoir UN paramètre {{1}} dans son corps : il reçoit le texte de la notification.
 * - templateLanguage : code langue du modèle (défaut « fr »)
 */
type WhatsAppConfig = {
  accessToken: string;
  phoneNumberId: string;
  businessAccountId?: string;
  templateName?: string;
  templateLanguage?: string;
  apiVersion?: string;
  apiBaseUrl?: string;
};

export class WhatsAppProvider {
  lastError: string | null = null;

  constructor(private readonly config: WhatsAppConfig) {}

  async sendMessage(phoneNumber: string, message: string): Promise<boolean> {
    this.lastError = null;
    try {
      if (!this.config.accessToken || !this.config.phoneNumberId) {
        throw new Error('Configuration WhatsApp incomplète (jeton ou ID du numéro manquant)');
      }
      const base = (this.config.apiBaseUrl || 'https://graph.facebook.com').replace(/\/+$/, '');
      const version = this.config.apiVersion || 'v21.0';
      const to = toInternationalDigits(phoneNumber);

      const body = this.config.templateName
        ? {
            messaging_product: 'whatsapp',
            to,
            type: 'template',
            template: {
              name: this.config.templateName,
              language: { code: this.config.templateLanguage || 'fr' },
              components: [{ type: 'body', parameters: [{ type: 'text', text: message }] }],
            },
          }
        : { messaging_product: 'whatsapp', to, type: 'text', text: { preview_url: false, body: message } };

      const res = await fetch(`${base}/${version}/${encodeURIComponent(this.config.phoneNumberId)}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.config.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err: any = await res.json().catch(() => ({}));
        throw new Error(`WhatsApp refusé (${res.status}) : ${err?.error?.message || 'erreur inconnue'}`);
      }
      return true;
    } catch (error: any) {
      this.lastError = error?.message || String(error);
      console.error('[WhatsAppProvider]', this.lastError);
      return false;
    }
  }
}
