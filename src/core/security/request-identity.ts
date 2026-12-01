/**
 * Identité de l'appelant, posée par le middleware APRÈS vérification du token JWT.
 * Le middleware supprime toujours les en-têtes x-user-id / x-user-role envoyés par
 * le client : ces valeurs sont donc fiables dans les routes /api/v1.
 */
export const NON_ADMIN_ROLES = ['CITIZEN', 'AGENT_TERRAIN', 'SUPER_ADMIN_TERRAIN'];

export function getRequestIdentity(request: Request) {
  const id = request.headers.get('x-user-id');
  const role = request.headers.get('x-user-role') || '';
  return {
    id,
    role,
    isAuthenticated: !!id,
    isAdmin: !!id && !NON_ADMIN_ROLES.includes(role),
  };
}
