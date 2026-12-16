import { FastifyInstance } from 'fastify';
import { authenticate } from '../../middleware/auth';
import * as authController from './auth.controller';

export async function authRoutes(fastify: FastifyInstance) {
  fastify.post('/register', authController.registerHandler);
  fastify.post('/login', authController.loginHandler);
  fastify.post('/refresh', authController.refreshHandler);
  fastify.post('/logout', authController.logoutHandler);
  fastify.get('/me', { preHandler: [authenticate] }, authController.meHandler);
}
