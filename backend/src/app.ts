import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { FastifyInstance } from 'fastify';
import { env } from './config/env';
import { query } from './config/database';
import { analyticsRoutes } from './modules/analytics/analytics.routes';
import { appointmentsRoutes } from './modules/appointments/appointments.routes';
import { auditLogsRoutes } from './modules/audit-logs/auditLogs.routes';
import { authRoutes } from './modules/auth/auth.routes';
import { availabilityRoutes } from './modules/availability/availability.routes';
import { consultationsRoutes } from './modules/consultations/consultations.routes';
import { consultationTypesRoutes } from './modules/consultation-types/consultationTypes.routes';
import { doctorsRoutes } from './modules/doctors/doctors.routes';
import { exportsRoutes } from './modules/exports/exports.routes';
import { notificationsRoutes } from './modules/notifications/notifications.routes';
import { patientsRoutes } from './modules/patients/patients.routes';
import { paymentsRoutes } from './modules/payments/payments.routes';
import { queueRoutes } from './modules/queue/queue.routes';
import { rolesRoutes } from './modules/roles/roles.routes';
import { schedulesRoutes } from './modules/schedules/schedules.routes';
import { settingsRoutes } from './modules/settings/settings.routes';
import { usersRoutes } from './modules/users/users.routes';
import { registerErrorHandler } from './plugins/errorHandler';
import { initSockets } from './sockets';

export async function buildApp(): Promise<FastifyInstance> {
  const fastify = Fastify({
    logger: env.NODE_ENV === 'development',
  });

  await fastify.register(helmet, {
    contentSecurityPolicy: false,
  });

  await fastify.register(cors, {
    origin: env.FRONTEND_URL.split(',').map((o) => o.trim()),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  await fastify.register(rateLimit, {
    max: env.NODE_ENV === 'test' ? 1000 : 200,
    timeWindow: '1 minute',
  });

  registerErrorHandler(fastify);

  fastify.get('/health', async (_request, reply) => {
    await query('SELECT 1');
    return reply.send({
      success: true,
      data: {
        status: 'ok',
        timestamp: new Date().toISOString(),
      },
    });
  });

  await fastify.register(authRoutes, { prefix: '/api/v1/auth' });
  await fastify.register(usersRoutes, { prefix: '/api/v1/users' });
  await fastify.register(settingsRoutes, { prefix: '/api/v1/settings' });
  await fastify.register(patientsRoutes, { prefix: '/api/v1/patients' });
  await fastify.register(doctorsRoutes, { prefix: '/api/v1/doctors' });
  await fastify.register(consultationTypesRoutes, { prefix: '/api/v1/consultation-types' });
  await fastify.register(schedulesRoutes, { prefix: '/api/v1/schedules' });
  await fastify.register(availabilityRoutes, { prefix: '/api/v1/availability' });
  await fastify.register(appointmentsRoutes, { prefix: '/api/v1/appointments' });
  await fastify.register(queueRoutes, { prefix: '/api/v1/queue' });
  await fastify.register(consultationsRoutes, { prefix: '/api/v1/consultations' });
  await fastify.register(notificationsRoutes, { prefix: '/api/v1/notifications' });
  await fastify.register(analyticsRoutes, { prefix: '/api/v1/analytics' });
  await fastify.register(paymentsRoutes, { prefix: '/api/v1/payments' });
  await fastify.register(rolesRoutes, { prefix: '/api/v1/roles' });
  await fastify.register(auditLogsRoutes, { prefix: '/api/v1/audit-logs' });
  await fastify.register(exportsRoutes, { prefix: '/api/v1/exports' });

  initSockets(fastify);

  return fastify;
}
