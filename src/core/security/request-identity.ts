/**
 * Identité de l'appelant, posée par le middleware APRÈS vérification du token JWT.
 * Le middleware supprime toujours les en-têtes x-user-id / x-user-role envoyés par
 * le client : ces valeurs sont donc fiables dans les routes /api/v1.
 */
export const NON_ADMIN_ROLES = ['CITIZEN', 'AGENT_TERRAIN', 'SUPER_ADMIN_TERRAIN'];

export function getRequestIdentity(request: Request) {
  const headers = (request as any)?.headers;
  const read = (name: string): string | null => (typeof headers?.get === 'function' ? headers.get(name) : null);
  const id = read('x-user-id');
  const role = read('x-user-role') || '';
  return {
    id,
    role,
    isAuthenticated: !!id,
    isAdmin: !!id && !NON_ADMIN_ROLES.includes(role),
  };
}
