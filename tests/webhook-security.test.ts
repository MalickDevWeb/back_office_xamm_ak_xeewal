import crypto from 'crypto';
import { prisma } from '../src/core/lib/prisma';
import { WebhookService } from '../src/features/finance/services/webhook.service';
import { CryptoUtil } from '../src/core/utils/crypto.util';

/**
 * Webhooks de paiement : sans secret configuré, la signature ne pouvait pas être vérifiée et les
 * fournisseurs (bouchons) acceptaient tout → n'importe qui pouvait confirmer un paiement.
 */
describe('Webhooks de paiement : signature obligatoire', () => {
  const orgId = `ORG_WH_${Date.now()}`;
  const payload = JSON.stringify({ organizationId: orgId, id: `evt_${Date.now()}`, idempotencyKey: 'tx-inexistante', status: 'SUCCEEDED' });

  beforeAll(async () => {
    await prisma.organization.create({ data: { id: orgId, name: 'Org webhook test', slug: `org-wh-${Date.now()}` } });
  });

  afterAll(async () => {
    await prisma.paymentWebhookEvent.deleteMany({ where: { provider: 'WAVE', eventId: { startsWith: 'evt_' } } }).catch(() => {});
    await prisma.paymentProviderConfig.deleteMany({ where: { organizationId: orgId } }).catch(() => {});
    await prisma.organization.delete({ where: { id: orgId } }).catch(() => {});
  });

  it('refuse un webhook quand aucun secret n’est configuré (même avec une signature)', async () => {
    await prisma.paymentProviderConfig.create({ data: { organizationId: orgId, provider: 'WAVE', enabled: true } });
    const res = await WebhookService.processWebhook('WAVE', payload, 'nimporte-quoi');
    expect(res.success).toBe(false);
    expect(res.message).toMatch(/Secret webhook non configuré/);
  });

  it('refuse une signature fausse quand le secret est configuré', async () => {
    await prisma.paymentProviderConfig.update({
      where: { organizationId_provider: { organizationId: orgId, provider: 'WAVE' } },
      data: { webhookSecretEncrypted: CryptoUtil.encryptConfig('secret-de-test') },
    });
    const res = await WebhookService.processWebhook('WAVE', payload, 'f'.repeat(64));
    expect(res.success).toBe(false);
    expect(res.message).toMatch(/Signature du webhook invalide/);
  });

  it('accepte la vérification d’une signature HMAC correcte (puis cherche la transaction)', async () => {
    const goodSig = crypto.createHmac('sha256', 'secret-de-test').update(payload).digest('hex');
    const res = await WebhookService.processWebhook('WAVE', payload, goodSig);
    // La signature passe ; la transaction de test n'existe pas : le refus vient de l'étape suivante
    expect(res.message).not.toMatch(/Signature|Secret webhook/);
  });
});
