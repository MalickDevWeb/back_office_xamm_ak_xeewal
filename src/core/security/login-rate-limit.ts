import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

/**
 * Limitation des tentatives de connexion (anti brute-force).
 *
 * Après MAX_FAILURES échecs (réponse 401) dans la fenêtre WINDOW_MS, la connexion
 * est bloquée pendant BLOCK_MS, à la fois pour le compte visé (email / téléphone)
 * et pour l'adresse IP. Une connexion réussie remet le compteur du compte à zéro.
 *
 * Les compteurs sont gardés en mémoire ET enregistrés dans un fichier
 * (RATE_LIMIT_STORE_FILE, par défaut /app/data/login-rate-limit.json) :
 * un redémarrage du serveur ne remet donc pas les compteurs à zéro.
 * Aucune modification de la base de données n'est nécessaire.
 */
const MAX_FAILURES = 5;
const MAX_FAILURES_PER_IP = 20;
const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 15 * 60 * 1000;

type Entry = { failures: number; firstFailureAt: number; blockedUntil: number };

const STORE_FILE =
  process.env.RATE_LIMIT_STORE_FILE ||
  path.join(process.cwd(), 'data', 'login-rate-limit.json');

const isExpired = (e: Entry, now: number) =>
  e.blockedUntil < now && now - e.firstFailureAt > WINDOW_MS;

function loadStore(): Map<string, Entry> {
  const map = new Map<string, Entry>();
  try {
    const raw = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) as Record<string, Entry>;
    const now = Date.now();
    for (const [k, e] of Object.entries(raw)) {
      if (e && typeof e.failures === 'number' && !isExpired(e, now)) map.set(k, e);
    }
  } catch {
    // Fichier absent ou illisible : on démarre avec des compteurs vides
  }
  return map;
}

const store = loadStore();

let saveTimer: NodeJS.Timeout | null = null;
let saveErrorLogged = false;

/** Enregistre les compteurs sur disque (regroupé, écriture atomique). */
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
      const tmp = `${STORE_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(store)));
      fs.renameSync(tmp, STORE_FILE);
    } catch (error: any) {
      if (!saveErrorLogged) {
        saveErrorLogged = true;
        console.error(`[LoginRateLimit] Impossible d'enregistrer ${STORE_FILE} :`, error?.message);
      }
    }
  }, 500);
}

function cleanup(now: number) {
  if (store.size < 5000) return;
  store.forEach((e, k) => {
    if (isExpired(e, now)) store.delete(k);
  });
}

function getClientIp(req: Request): string {
  const realIp = req.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return 'unknown';
}

function blockedFor(key: string, now: number): number {
  const e = store.get(key);
  return e && e.blockedUntil > now ? e.blockedUntil - now : 0;
}

function recordFailure(key: string, max: number, now: number) {
  let e = store.get(key);
  if (!e || now - e.firstFailureAt > WINDOW_MS) {
    e = { failures: 0, firstFailureAt: now, blockedUntil: 0 };
  }
  e.failures += 1;
  if (e.failures >= max) {
    e.blockedUntil = now + BLOCK_MS;
    e.failures = 0;
    e.firstFailureAt = now;
  }
  store.set(key, e);
}

export function withLoginRateLimit<R extends Request>(
  scope: string,
  handler: (req: R) => Promise<Response>
) {
  return async (req: R): Promise<Response> => {
    const now = Date.now();
    cleanup(now);

    let identifier = '';
    try {
      const body = await req.clone().json();
      identifier = String(body?.email ?? body?.telephone ?? '').trim().toLowerCase();
    } catch {
      // corps illisible : la route renverra elle-même une erreur
    }

    const ipKey = `${scope}:ip:${getClientIp(req)}`;
    const idKey = identifier ? `${scope}:id:${identifier}` : '';

    const wait = Math.max(blockedFor(ipKey, now), idKey ? blockedFor(idKey, now) : 0);
    if (wait > 0) {
      const minutes = Math.ceil(wait / 60000);
      return NextResponse.json(
        { success: false, message: `Trop de tentatives. Réessayez dans ${minutes} minute(s).` },
        { status: 429, headers: { 'Retry-After': String(Math.ceil(wait / 1000)) } }
      );
    }

    const res = await handler(req);

    if (res.status === 401) {
      recordFailure(ipKey, MAX_FAILURES_PER_IP, now);
      if (idKey) recordFailure(idKey, MAX_FAILURES, now);
      scheduleSave();
    } else if (res.status >= 200 && res.status < 300 && idKey && store.delete(idKey)) {
      scheduleSave();
    }
    return res;
  };
}
