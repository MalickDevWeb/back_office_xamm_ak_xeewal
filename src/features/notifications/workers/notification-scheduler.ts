import { NotificationProcessor } from './notification-processor';

/**
 * Planificateur interne : traite les notifications en attente (et programmées arrivées à échéance)
 * à intervalle régulier, tant que le serveur tourne. Aucun cron externe n'est nécessaire.
 *
 * Variables d'environnement (optionnelles) :
 *   NOTIFICATIONS_WORKER=off                     → désactive le planificateur
 *   NOTIFICATIONS_WORKER_INTERVAL_SECONDS=60     → fréquence (minimum 15 s)
 */
let started = false;
let running = false;

export function startNotificationWorker() {
  if (started) return;
  started = true;

  const seconds = Math.max(15, Number(process.env.NOTIFICATIONS_WORKER_INTERVAL_SECONDS) || 60);
  const processor = new NotificationProcessor();

  const tick = async () => {
    if (running) return; // le lot précédent n'est pas terminé
    running = true;
    try {
      const count = await processor.processPendingNotifications();
      if (count > 0) console.log(`[NotificationWorker] ${count} notification(s) traitée(s)`);
    } catch (error: any) {
      console.error('[NotificationWorker] Erreur :', error?.message || error);
    } finally {
      running = false;
    }
  };

  setTimeout(tick, 15_000);
  setInterval(tick, seconds * 1000);
  console.log(`[NotificationWorker] Démarré : traitement des notifications toutes les ${seconds} s`);
}
