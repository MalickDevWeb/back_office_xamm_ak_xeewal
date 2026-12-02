/**
 * Exécuté une fois au démarrage du serveur Next.js (next start / conteneur Docker).
 * Lance le planificateur interne d'envoi des notifications.
 * Désactivé sur Vercel (fonctions serverless : pas de processus permanent) et si NOTIFICATIONS_WORKER=off.
 *
 * Forme imposée par Next.js : la condition `process.env.NEXT_RUNTIME === 'nodejs'` est évaluée à la
 * compilation, ce qui retire l'import (modules Node : http, web-push…) du bundle « edge ».
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (!process.env.VERCEL && process.env.NOTIFICATIONS_WORKER !== 'off') {
      const { startNotificationWorker } = await import('./features/notifications/workers/notification-scheduler');
      startNotificationWorker();
    }
  }
}
