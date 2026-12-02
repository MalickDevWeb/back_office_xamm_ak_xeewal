export const runtime = 'nodejs';
import { NextRequest } from 'next/server';
import { handleDeleteAll } from '@/core/lib/bulk-delete';
import { requirePermission } from '@/core/security/permission.guard';

// Supprime TOUS les éléments (en-tête X-Confirm: DELETE_ALL requis) : réservé aux admins ayant la permission 'commissions.delete'
export const DELETE = requirePermission('commissions.delete', async (req: NextRequest) => handleDeleteAll(req, 'commission'));
