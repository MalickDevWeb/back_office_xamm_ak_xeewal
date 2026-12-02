export const runtime = 'nodejs';
import { NextResponse } from 'next/server';
import { requireTechnicalSuperAdmin } from '@/core/security/rbac-guards';
import { getRequestIdentity } from '@/core/security/request-identity';
import { NotificationConfigService, isNotificationProvider } from '@/features/notifications/services/notification-config.service';
import { AuditService } from '@/features/finance/services/audit.service';

/**
 * Fournisseurs d'envoi des notifications (SMTP, SMS, WhatsApp) — page « API & Providers ».
 * (Les fournisseurs de PAIEMENT ont leur propre route : /api/v1/admin/payment-providers.)
 */

// GET : configuration de chaque fournisseur, SANS les secrets (seulement « enregistré : oui/non »)
async function handleGET() {
  try {
    const data = await NotificationConfigService.list();
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error('GET /settings/providers error:', error);
    return NextResponse.json({ success: false, message: 'Erreur lors du chargement des fournisseurs' }, { status: 500 });
  }
}

// POST : { provider, isActive?, config } — un secret laissé vide conserve la valeur enregistrée
async function handlePOST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { provider, config } = body || {};
    if (!isNotificationProvider(provider)) {
      return NextResponse.json(
        { success: false, message: 'Fournisseur invalide (SMTP, MOCK_SMS, ORANGE_SMS, CUSTOM_SMS ou WHATSAPP)' },
        { status: 400 }
      );
    }
    const isActive = body.isActive !== false;
    const me = getRequestIdentity(request);
    const result = await NotificationConfigService.save(provider, config || {}, isActive, me.id);
    if (!result.ok) return NextResponse.json({ success: false, message: result.message }, { status: 400 });

    await AuditService.log({
      actorId: me.id || 'Admin',
      action: 'NOTIFICATION_PROVIDER_CONFIGURED',
      category: 'SECURITY',
      severity: 'HIGH',
      entityType: 'ExternalService',
      entityId: provider,
      metadata: { provider, isActive },
    }).catch(() => null);

    return NextResponse.json({ success: true, message: 'Configuration enregistrée et chiffrée' });
  } catch (error: any) {
    console.error('POST /settings/providers error:', error);
    return NextResponse.json({ success: false, message: "Erreur lors de l'enregistrement" }, { status: 500 });
  }
}

// Réservé au super administrateur technique (console /maintenance_sat) : le client n'y a pas accès
export const GET = requireTechnicalSuperAdmin(handleGET);
export const POST = requireTechnicalSuperAdmin(handlePOST);
