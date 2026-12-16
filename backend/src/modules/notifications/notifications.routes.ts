import { FastifyInstance } from 'fastify';
import { query } from '../../config/database';
import { authenticate, authorizeRoles } from '../../middleware/auth';

export async function notificationsRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const q = request.query as { limit?: string; patientId?: string };
      const limit = Math.min(100, Math.max(1, Number(q.limit || 30)));

      if (request.user!.role === 'PATIENT') {
        const res = await query(
          `SELECT n.*
           FROM notifications n
           WHERE n.patient_id = $1
           ORDER BY n.created_at DESC
           LIMIT $2`,
          [request.user!.patientId, limit]
        );
        return reply.send({ success: true, data: res.rows });
      }

      const params: unknown[] = [];
      const conditions: string[] = [];
      if (request.user!.role !== 'SUPER_ADMIN' && request.user!.clinicId) {
        params.push(request.user!.clinicId);
        conditions.push(`n.clinic_id = $${params.length}`);
      }
      if (q.patientId) {
        params.push(q.patientId);
        conditions.push(`n.patient_id = $${params.length}`);
      }
      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      params.push(limit);

      const res = await query(
        `SELECT n.*, p.full_name AS patient_name
         FROM notifications n
         LEFT JOIN patients p ON p.id = n.patient_id
         ${where}
         ORDER BY n.created_at DESC
         LIMIT $${params.length}`,
        params
      );
      return reply.send({ success: true, data: res.rows });
    }
  );
}
