import { ISmsProvider } from '@/core/interfaces/notification-providers.interface';
import { toE164 } from '../phone.util';

/**
 * Fournisseur SMS générique (« API personnalisée »).
 *
 * Envoie : POST {endpoint}
 *   Authorization: Bearer {apiKey}   (ou la valeur telle quelle si elle contient déjà un schéma, ex. « Basic … »)
 *   Content-Type: application/json
 *   { "to": "+221771234567", "message": "…", "sender": "{senderId}" }
 * Toute réponse HTTP 2xx est considérée comme un succès.
 */
type CustomConfig = { endpoint: string; apiKey?: string; senderId?: string };

export class CustomSmsProvider implements ISmsProvider {
  lastError: string | null = null;

  constructor(private readonly config: CustomConfig) {}

  async sendSms(phoneNumber: string, message: string): Promise<boolean> {
    this.lastError = null;
    try {
      if (!this.config.endpoint) throw new Error("URL de l'API SMS manquante");
      const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
      const key = String(this.config.apiKey || '').trim();
      if (key) headers.Authorization = /\s/.test(key) ? key : `Bearer ${key}`;

      const res = await fetch(this.config.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ to: toE164(phoneNumber), message, sender: this.config.senderId || undefined }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`API SMS : réponse ${res.status} ${text.slice(0, 200)}`.trim());
      }
      return true;
    } catch (error: any) {
      this.lastError = error?.message || String(error);
      console.error('[CustomSmsProvider]', this.lastError);
      return false;
    }
  }
}
