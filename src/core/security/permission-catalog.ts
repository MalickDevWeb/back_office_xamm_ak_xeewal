import { prisma } from '../lib/prisma';

/**
 * Catalogue COMPLET des permissions utilisées par le code (serveur et écrans).
 *
 * Problème corrigé : le seeder RBAC ne tourne pas en production ; une trentaine de permissions
 * vérifiées par les routes (messages.delete, besoins.read, sondages.update, finance.payments.*…)
 * n'existaient donc pas en base : impossible de les accorder à un profil, et seul un super
 * administrateur pouvait faire ces actions.
 *
 * ensurePermissionCatalog() AJOUTE ce qui manque (modules, permissions, activation du module pour
 * l'organisation) et ne modifie ni ne supprime rien d'existant : aucun rôle ni droit n'est changé.
 */
interface CatalogModule {
  slug: string;
  name: string;
  description: string;
  icon: string;
  permissions: string[];
}

export const PERMISSION_CATALOG: CatalogModule[] = [
  { slug: 'dashboard', name: 'Dashboard', description: 'Vue globale et métriques', icon: 'fa-chart-pie', permissions: ['dashboard.read'] },
  {
    slug: 'members', name: 'Membres', description: 'Gestion des adhérents', icon: 'fa-users',
    permissions: ['members.read', 'members.create', 'members.update', 'members.delete', 'members.export'],
  },
  {
    slug: 'besoins', name: 'Besoins', description: 'Besoins déclarés par les citoyens', icon: 'fa-hand-holding-heart',
    permissions: ['besoins.read', 'besoins.create', 'besoins.update', 'besoins.delete'],
  },
  {
    slug: 'idees', name: 'Idées', description: 'Idées proposées par les citoyens', icon: 'fa-lightbulb',
    permissions: ['idees.read', 'idees.update', 'idees.delete'],
  },
  {
    slug: 'messages', name: 'Messages', description: 'Messages reçus via le site public', icon: 'fa-envelope',
    permissions: ['messages.read', 'messages.update', 'messages.delete'],
  },
  {
    slug: 'sondages', name: 'Sondages', description: 'Sondages publics et résultats', icon: 'fa-square-poll-vertical',
    permissions: ['sondages.read', 'sondages.create', 'sondages.update', 'sondages.delete'],
  },
  {
    slug: 'events', name: 'Agenda', description: 'Événements', icon: 'fa-calendar-days',
    permissions: ['events.read', 'events.create', 'events.update', 'events.delete', 'events.publish', 'events.assign'],
  },
  {
    slug: 'activities', name: 'Activités', description: 'Galerie des activités', icon: 'fa-camera-retro',
    permissions: ['activities.read', 'activities.create', 'activities.update', 'activities.delete', 'activities.publish', 'activities.assign'],
  },
  {
    slug: 'poles', name: "Pôles d'action", description: 'Pôles et objectifs', icon: 'fa-layer-group',
    permissions: ['poles.read', 'poles.create', 'poles.update', 'poles.delete', 'poles.assign', 'poles.remove'],
  },
  {
    slug: 'commissions', name: 'Commissions', description: 'Commissions de travail', icon: 'fa-people-group',
    permissions: ['commissions.read', 'commissions.create', 'commissions.update', 'commissions.delete'],
  },
  {
    slug: 'comptes_rendus', name: 'Comptes rendus', description: 'Comptes rendus de réunion', icon: 'fa-file-lines',
    permissions: ['comptes_rendus.read', 'comptes_rendus.create', 'comptes_rendus.update', 'comptes_rendus.delete', 'comptes_rendus.export'],
  },
  {
    slug: 'content', name: 'Contenu', description: 'Pages et contenu éditorial', icon: 'fa-pen-nib',
    permissions: ['content.read', 'content.create', 'content.update', 'content.delete', 'content.publish'],
  },
  {
    slug: 'notifications', name: 'Notifications', description: 'Envoi de notifications', icon: 'fa-bell',
    permissions: ['notifications.read', 'notifications.create'],
  },
  {
    slug: 'agents_terrain', name: 'Agents terrain', description: 'Agents et super admins terrain', icon: 'fa-person-walking',
    permissions: ['agents_terrain.read', 'agents_terrain.manage'],
  },
  {
    slug: 'groups', name: 'Groupes', description: 'Groupes et membres', icon: 'fa-users-rectangle',
    permissions: ['groups.read', 'groups.create', 'groups.update', 'groups.delete', 'groups.assign', 'groups.remove', 'groups.write'],
  },
  {
    slug: 'finance', name: 'Finance', description: 'Cotisations, paiements, dépenses, comptes', icon: 'fa-sack-dollar',
    permissions: [
      'finance.dashboard.read',
      'finance.contributions.read', 'finance.contributions.create', 'finance.contributions.update', 'finance.contributions.delete', 'finance.contributions.confirm',
      'finance.payments.read', 'finance.payments.create', 'finance.payments.confirm', 'finance.payments.reject', 'finance.payments.cancel', 'finance.payments.refund',
      'finance.expenses.read', 'finance.expenses.view', 'finance.expenses.create', 'finance.expenses.update', 'finance.expenses.submit',
      'finance.expenses.approve', 'finance.expenses.reject', 'finance.expenses.pay',
      'finance.accounts.read', 'finance.accounts.write', 'finance.movements.read',
      'finance.reports.read', 'finance.reports.export',
      'finance.providers.read', 'finance.providers.write',
    ],
  },
  { slug: 'settings', name: 'Paramètres', description: 'Paramètres, profils et droits', icon: 'fa-gear', permissions: ['settings.read', 'settings.update', 'rbac.manage'] },
];

export const ALL_CATALOG_PERMISSIONS = new Set(PERMISSION_CATALOG.flatMap((m) => m.permissions));

let ensured: Promise<number> | null = null;

/** Ajoute les modules / permissions manquants (une fois par processus). Retourne le nombre d'ajouts. */
export function ensurePermissionCatalog(): Promise<number> {
  if (!ensured) {
    ensured = doEnsure().catch((e) => {
      ensured = null; // nouvel essai au prochain appel
      console.error('[RBAC] Catalogue des permissions :', e?.message || e);
      return 0;
    });
  }
  return ensured;
}

async function doEnsure(): Promise<number> {
  const [modules, permissions, orgs] = await Promise.all([
    prisma.module.findMany({ select: { id: true, slug: true } }),
    prisma.permission.findMany({ select: { slug: true } }),
    prisma.organization.findMany({ select: { id: true } }),
  ]);
  const moduleBySlug = new Map(modules.map((m) => [m.slug, m.id]));
  const existingPerms = new Set(permissions.map((p) => p.slug));
  let added = 0;

  for (const mod of PERMISSION_CATALOG) {
    const missing = mod.permissions.filter((p) => !existingPerms.has(p));
    if (!missing.length) continue;

    let moduleId = moduleBySlug.get(mod.slug);
    if (!moduleId) {
      const created = await prisma.module.create({
        data: { slug: mod.slug, name: mod.name, description: mod.description, icon: mod.icon, isSystem: false },
      });
      moduleId = created.id;
      moduleBySlug.set(mod.slug, moduleId);
      added++;
      // Nouveau module : activé pour l'organisation (sinon ses permissions seraient sans effet)
      for (const org of orgs) {
        await prisma.organizationModule
          .upsert({
            where: { organizationId_moduleId: { organizationId: org.id, moduleId } },
            update: {},
            create: { organizationId: org.id, moduleId, enabled: true, enabledAt: new Date(), enabledBy: 'catalogue' },
          })
          .catch(() => null);
      }
    }

    for (const slug of missing) {
      await prisma.permission
        .create({ data: { slug, moduleId, description: slug } })
        .then(() => { added++; existingPerms.add(slug); })
        .catch(() => null); // créée entre-temps par un autre processus
    }
  }
  if (added) console.info(`[RBAC] Catalogue des permissions complété : ${added} ajout(s).`);
  return added;
}
