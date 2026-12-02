export const runtime = 'nodejs';
import { NextRequest } from 'next/server';
import { handleBulkDelete } from '@/core/lib/bulk-delete';
import { requirePermission } from '@/core/security/permission.guard';

// Supprime la sélection : réservé aux admins ayant la permission 'commissions.delete'
export const POST = requirePermission('commissions.delete', async (req: NextRequest) => handleBulkDelete(req, 'commission'));
