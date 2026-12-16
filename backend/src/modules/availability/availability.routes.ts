import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getDoctorQueueAvailability } from './availability.service';

const availabilityQuerySchema = z.object({
  doctorId: z.string().uuid(),
  consultationTypeId: z.string().uuid().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function availabilityRoutes(fastify: FastifyInstance) {
  fastify.get('/', async (request, reply) => {
    const q = availabilityQuerySchema.parse(request.query);
    const data = await getDoctorQueueAvailability(q);
    return reply.send({ success: true, data });
  });
}
