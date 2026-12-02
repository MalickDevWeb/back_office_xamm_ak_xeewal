import { ISmsProvider } from '@/core/interfaces/notification-providers.interface';
import { toE164 } from '../phone.util';

/**
 * Orange SMS API (Orange Developer — « SMS Sénégal »).
 *
 * Configuration (page « API & Providers ») :
 * - apiKey : l'« Authorization header » fourni par le portail Orange Developer
 *            (« Basic xxxx… », ou seulement la partie base64)
 * - senderId : numéro expéditeur de l'application, ex. « tel:+2210000 » ou « +2210000 »
 * - senderName : nom affiché (optionnel, doit être validé par Orange)
 *
 * Flux : POST /oauth/v3/token (client_credentials) puis
 *        POST /smsmessaging/v1/outbound/{senderAddress}/requests
 */
type OrangeConfig = { apiKey: string; senderId: string; senderName?: string; apiBaseUrl?: string };

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

export class OrangeSmsProvider implements ISmsProvider {
  lastError: string | null = null;
  private readonly baseUrl: string;

  constructor(private readonly config: OrangeConfig) {
    this.baseUrl = (config.apiBaseUrl || 'https://api.orange.com').replace(/\/+$/, '');
  }

  private get authorizationHeader(): string {
    const key = String(this.config.apiKey || '').trim();
    return /^basic\s/i.test(key) ? key : `Basic ${key}`;
  }

  private get senderAddress(): string {
    const raw = String(this.config.senderId || '').trim();
    return raw.startsWith('tel:') ? raw : `tel:${raw.startsWith('+') ? raw : '+' + raw.replace(/\D/g, '')}`;
  }

  private async getAccessToken(): Promise<string> {
    const cacheKey = this.baseUrl + '|' + this.authorizationHeader;
    const cached = tokenCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

    const res = await fetch(`${this.baseUrl}/oauth/v3/token`, {
      method: 'POST',
      headers: {
        Authorization: this.authorizationHeader,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: 'grant_type=client_credentials',
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      throw new Error(`Authentification Orange refusée (${res.status}) : ${data.error_description || data.error || 'clé invalide'}`);
    }
    tokenCache.set(cacheKey, { token: data.access_token, expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000 });
    return data.access_token;
  }

  async sendSms(phoneNumber: string, message: string): Promise<boolean> {
    this.lastError = null;
    try {
      if (!this.config.apiKey || !this.config.senderId) throw new Error('Configuration Orange incomplète (clé ou numéro expéditeur manquant)');
      const token = await this.getAccessToken();
      const sender = this.senderAddress;
      const body: any = {
        outboundSMSMessageRequest: {
          address: `tel:${toE164(phoneNumber)}`,
          senderAddress: sender,
          outboundSMSTextMessage: { message },
        },
      };
      if (this.config.senderName) body.outboundSMSMessageRequest.senderName = this.config.senderName;

      const res = await fetch(`${this.baseUrl}/smsmessaging/v1/outbound/${encodeURIComponent(sender)}/requests`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err: any = await res.json().catch(() => ({}));
        const detail = err?.requestError?.serviceException?.text || err?.requestError?.policyException?.text || err?.message || '';
        throw new Error(`Envoi Orange refusé (${res.status}) ${detail}`.trim());
      }
      return true;
    } catch (error: any) {
      this.lastError = error?.message || String(error);
      console.error('[OrangeSmsProvider]', this.lastError);
      return false;
    }
  }
}
