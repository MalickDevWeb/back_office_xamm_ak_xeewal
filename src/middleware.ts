import { NextResponse } from 'next/server';
import { config as envConfig } from '@/core/lib/env';
import type { NextRequest } from 'next/server';
import { jwtVerify, type JWTPayload } from 'jose';

type Rule = [method: string, path: RegExp];

const API = '/api/v1';
const p = (pattern: string) => new RegExp(`^${API}${pattern}$`);

/**
 * Endpoints accessibles SANS token (site public, formulaires, connexions, webhooks signés).
 * Tout ce qui n'est pas listé ici exige un token valide.
 */
const PUBLIC_RULES: Rule[] = [
  // Connexions
  ['POST', p('/auth/login')],
  ['POST', p('/maintenance_sat/login')],
  ['POST', p('/agents-terrain/login')],
  ['POST', p('/super-admin-terrain/login')],
  // Formulaires publics
  ['POST', p('/besoins')],
  ['POST', p('/adherents')],
  ['POST', p('/idees')],
  ['POST', p('/messages')],
  ['POST', p('/upload-audio')],
  ['POST', p('/upload-public')], // images uniquement, 15 Mo max (vérifié dans la route)
  ['POST', p('/push/subscribe')],
  ['POST', p('/sondages/[^/]+/vote')],
  // Webhooks de paiement (vérifient eux-mêmes leur signature)
  ['POST', p('/webhooks/payment')],
  ['POST', p('/webhooks/payments')],
  ['POST', p('/finance/webhooks/wave')],
  ['POST', p('/finance/webhooks/orange-money')],
  // Lectures du site public
  ['GET', p('/health')],
  ['GET', p('/keepalive')],
  ['GET', p('/editorial')],
  ['GET', p('/activites')],
  ['GET', p('/poles')],
  ['GET', p('/sondages')],
  ['GET', p('/settings')],
  ['GET', p('/options')],
  ['GET', p('/centres-vote')],
  ['GET', p('/evenements')],
  ['GET', p('/evenements/visibility')], // statuts d'événements visibles sur le site
  ['GET', p('/visibility/[^/]+')], // statuts visibles sur le site, par module (activités, pôles, sondages…)
  ['GET', p('/adherents/[^/]+')], // vérification de carte : vue publique limitée (voir la route)
  // Cron (protégé par son propre secret)
  ['GET', p('/cron/process-notifications')],
];

/**
 * Rôles « non administrateurs » : ils n'ont accès qu'à leur liste blanche.
 * Les tokens administrateurs (auth/login, maintenance) ont accès au reste,
 * les droits fins restant vérifiés route par route (requirePermission).
 */
const RESTRICTED_ROLE_RULES: Record<string, Rule[]> = {
  CITIZEN: [
    ['GET', p('/citoyen/me')],
    ['GET', p('/me/notifications')],
    ['PATCH', p('/me/notifications/[^/]+/read')],
  ],
  AGENT_TERRAIN: [
    ['POST', p('/agents-terrain/adhesion')],
    ['GET', p('/me/notifications')],
    ['PATCH', p('/me/notifications/[^/]+/read')],
  ],
  SUPER_ADMIN_TERRAIN: [
    ['GET', p('/adherents')],
    ['GET', p('/agents-terrain')],
    ['POST', p('/agents-terrain')],
    ['PUT', p('/agents-terrain/[^/]+')],
    ['DELETE', p('/agents-terrain/[^/]+')],
  ],
};

const matches = (rules: Rule[], method: string, path: string) =>
  rules.some(([m, re]) => m === method && re.test(path));

/** Token émis par auth/login (contient `permissions`) ou par maintenance_sat/login (SUPER_ADMIN). */
const isAdminToken = (payload: JWTPayload) =>
  payload.role === 'SUPER_ADMIN' || Array.isArray((payload as any).permissions);

export async function middleware(request: NextRequest) {
  // CORS Handling - dynamic origin based on CORS_ORIGINS env
  const origin = request.headers.get('origin') || '*';
  const allowedOrigins = envConfig.corsOrigins ? envConfig.corsOrigins.split(',') : ['*'];

  const isAllowedOrigin = allowedOrigins.includes('*') || allowedOrigins.includes(origin);
  const corsHeaders = {
    'Access-Control-Allow-Origin': isAllowedOrigin ? origin : allowedOrigins[0],
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Confirm, x-confirm',
  };

  // Handle preflight requests
  if (request.method === 'OPTIONS') {
    return NextResponse.json({}, { headers: corsHeaders });
  }

  const deny = (status: number, message: string) =>
    NextResponse.json({ success: false, message }, { status, headers: corsHeaders });

  const path = request.nextUrl.pathname.replace(/\/+$/, '') || '/';
  const method = request.method;

  // Les en-têtes d'identité ne doivent JAMAIS venir du client : on les retire,
  // puis on les remplit uniquement à partir d'un token vérifié.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete('x-user-id');
  requestHeaders.delete('x-user-role');

  if (path.startsWith(`${API}/`)) {
    const isPublic = matches(PUBLIC_RULES, method, path);
    const authHeader = request.headers.get('authorization');

    let payload = null as JWTPayload | null;
    if (authHeader?.startsWith('Bearer ')) {
      try {
        const secret = new TextEncoder().encode(envConfig.jwtSecret);
        const verified = await jwtVerify(authHeader.slice(7), secret);
        payload = verified.payload;
      } catch {
        if (!isPublic) return deny(401, 'Token invalide');
      }
    }

    if (!isPublic) {
      if (!payload) return deny(401, 'Non autorisé');

      const role = String(payload.role ?? '');
      const restrictedRules = RESTRICTED_ROLE_RULES[role];
      const allowed = restrictedRules
        ? matches(restrictedRules, method, path)
        : isAdminToken(payload);

      if (!allowed) return deny(403, 'Accès refusé pour ce profil');
    }

    if (payload) {
      const userId = (payload as any).id ?? payload.sub;
      if (userId) requestHeaders.set('x-user-id', String(userId));
      if (payload.role) requestHeaders.set('x-user-role', String(payload.role));
    }
  }

  // Forward the request and attach CORS headers (dynamic origin, no credentials)
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Access-Control-Allow-Origin', corsHeaders['Access-Control-Allow-Origin']);
  response.headers.set('Access-Control-Allow-Methods', corsHeaders['Access-Control-Allow-Methods']);
  response.headers.set('Access-Control-Allow-Headers', corsHeaders['Access-Control-Allow-Headers']);
  return response;
}

export const config = {
  matcher: '/api/:path*',
};
