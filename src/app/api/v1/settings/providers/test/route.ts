export const runtime = 'nodejs';
import { NextResponse } from 'next/server';
import { requirePermission } from '@/core/security/permission.guard';
import { NotificationProviderFactory } from '@/features/notifications/factories/notification-provider.factory';
import { MockSmsProvider } from '@/features/notifications/providers/sms/mock-sms.provider';

/**
 * POST { provider: 'EMAIL' | 'SMS' | 'WHATSAPP', to } — envoie immédiatement un message de test
 * avec la configuration ENREGISTRÉE et active. Sert à vérifier de nouvelles clés en un clic.
 */
async function handlePOST(request: Request) {
  try {
    const { provider, to } = await request.json().catch(() => ({}));
    const dest = String(to || '').trim();
    if (!dest) return NextResponse.json({ success: false, message: 'Destinataire requis' }, { status: 400 });

    const stamp = new Date().toLocaleString('fr-FR', { timeZone: 'Africa/Dakar' });
    const text = `Message de test JÀMM AK XÉEWAL (${stamp}) : la configuration fonctionne.`;

    if (provider === 'EMAIL') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dest)) return NextResponse.json({ success: false, message: 'Adresse email invalide' }, { status: 400 });
      const p = await NotificationProviderFactory.getEmailProvider();
      if (!p) return NextResponse.json({ success: false, message: 'SMTP non configuré ou inactif' }, { status: 400 });
      const ok = await p.sendEmail(dest, 'Test de configuration SMTP', text);
      return NextResponse.json({ success: ok, message: ok ? `Email de test envoyé à ${dest}` : `Échec : ${p.lastError || 'erreur inconnue'}` }, { status: ok ? 200 : 502 });
    }

    if (provider === 'SMS' || provider === 'WHATSAPP') {
      if (dest.replace(/\D/g, '').length < 9) return NextResponse.json({ success: false, message: 'Numéro invalide' }, { status: 400 });
      const p = provider === 'SMS' ? await NotificationProviderFactory.getSmsProvider() : await NotificationProviderFactory.getWhatsAppProvider();
      if (!p) return NextResponse.json({ success: false, message: `${provider === 'SMS' ? 'Aucun fournisseur SMS actif' : 'WhatsApp non configuré'}` }, { status: 400 });
      const ok = provider === 'SMS' ? await (p as any).sendSms(dest, text) : await (p as any).sendMessage(dest, text);
      const simulated = p instanceof MockSmsProvider;
      return NextResponse.json(
        { success: ok, message: ok ? (simulated ? 'Simulation : aucun SMS réel envoyé (fournisseur « Mock »)' : `Message de test envoyé au ${dest}`) : `Échec : ${(p as any).lastError || 'erreur inconnue'}` },
        { status: ok ? 200 : 502 }
      );
    }

    return NextResponse.json({ success: false, message: 'provider doit valoir EMAIL, SMS ou WHATSAPP' }, { status: 400 });
  } catch (error: any) {
    console.error('POST /settings/providers/test error:', error);
    return NextResponse.json({ success: false, message: "Erreur lors de l'envoi du test" }, { status: 500 });
  }
}

export const POST = requirePermission('settings.update', handlePOST);
