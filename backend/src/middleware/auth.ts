import { FastifyReply, FastifyRequest } from 'fastify';
import { AuthUser, RoleName } from '../types';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';
import { verifyAccessToken } from '../utils/jwt';

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

export async function authenticate(request: FastifyRequest): Promise<void> {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new UnauthorizedError('Missing or invalid authorization header');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new UnauthorizedError('Empty bearer token');
  }

  try {
    request.user = verifyAccessToken(token);
  } catch {
    throw new UnauthorizedError('Invalid or expired access token');
  }
}

export function authorizeRoles(...allowedRoles: RoleName[]) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    if (!request.user) {
      await authenticate(request);
    }
    if (!request.user || !allowedRoles.includes(request.user.role)) {
      throw new ForbiddenError('Insufficient role permissions for this resource');
    }
  };
}
