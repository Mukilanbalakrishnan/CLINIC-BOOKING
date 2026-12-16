import { FastifyReply, FastifyRequest } from 'fastify';
import { loginSchema, logoutSchema, refreshSchema, registerSchema } from './auth.schema';
import * as authService from './auth.service';

export async function registerHandler(request: FastifyRequest, reply: FastifyReply) {
  const body = registerSchema.parse(request.body);
  const result = await authService.registerPatient({
    ...body,
    ipAddress: request.ip,
  });
  return reply.status(201).send({ success: true, data: result });
}

export async function loginHandler(request: FastifyRequest, reply: FastifyReply) {
  const body = loginSchema.parse(request.body);
  const result = await authService.login({
    ...body,
    ipAddress: request.ip,
  });
  return reply.status(200).send({ success: true, data: result });
}

export async function refreshHandler(request: FastifyRequest, reply: FastifyReply) {
  const body = refreshSchema.parse(request.body);
  const result = await authService.refresh(body.refreshToken);
  return reply.status(200).send({ success: true, data: result });
}

export async function logoutHandler(request: FastifyRequest, reply: FastifyReply) {
  const body = logoutSchema.parse(request.body);
  await authService.logout(body.refreshToken);
  return reply.status(200).send({ success: true, data: { loggedOut: true } });
}

export async function meHandler(request: FastifyRequest, reply: FastifyReply) {
  const user = await authService.getCurrentUser(request.user!.id);
  return reply.status(200).send({ success: true, data: user });
}
