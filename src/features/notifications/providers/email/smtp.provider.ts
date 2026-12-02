import * as nodemailer from 'nodemailer';
import { IEmailProvider } from '@/core/interfaces/notification-providers.interface';

export class SmtpProvider implements IEmailProvider {
  lastError: string | null = null;
  private transporter: nodemailer.Transporter;
  private fromEmail: string;

  constructor(config: { host: string; port: number; secure: boolean; user: string; pass: string; from: string }) {
    this.fromEmail = config.from || '"SEN AURA TECH" <noreply@senauratech.sn>';
    this.transporter = nodemailer.createTransport({
      host: config.host,
      port: Number(config.port),
      // SSL direct sur le port 465 ; STARTTLS automatique sur 587/25
      // (cocher « SSL/TLS » avec le port 587 ferait échouer la connexion : on l'ignore dans ce cas)
      secure: Number(config.port) === 465 ||
        ((config.secure === true || String(config.secure) === 'true') && ![25, 587].includes(Number(config.port))),
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      auth: config.user ? { user: config.user, pass: config.pass } : undefined
    });
  }

  async sendEmail(to: string, subject: string, text: string, html?: string): Promise<boolean> {
    this.lastError = null;
    try {
      const mailOptions = {
        from: this.fromEmail,
        to,
        subject,
        text,
        html: html || text
      };

      const info = await this.transporter.sendMail(mailOptions);
      console.log(`[SmtpProvider] Message sent: %s`, info.messageId);
      return true;
    } catch (error: any) {
      this.lastError = error?.message || String(error);
      console.error('[SmtpProvider] Error sending email:', this.lastError);
      return false;
    }
  }
}
