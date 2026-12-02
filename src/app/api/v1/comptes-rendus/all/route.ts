export const runtime = 'nodejs';
import { NextRequest } from 'next/server';
import { handleDeleteAll } from '@/core/lib/bulk-delete';
import { requirePermission } from '@/core/security/permission.guard';

// Supprime TOUS les éléments (en-tête X-Confirm: DELETE_ALL requis) : réservé aux admins ayant la permission 'comptes_rendus.delete'
export const DELETE = requirePermission('comptes_rendus.delete', async (req: NextRequest) => handleDeleteAll(req, 'compteRendu'));
