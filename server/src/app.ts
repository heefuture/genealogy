import Fastify from 'fastify'
import { ApiError } from './errors.js'

export function createApp(checkDatabase: () => Promise<boolean>) {
  const app = Fastify({logger:false, bodyLimit: 16384, requestTimeout: 10000})
  const response = (status:string) => ({service:'genealogy', version:1, status})
  let checking: Promise<boolean> | undefined
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('Cache-Control', 'no-store')
    return payload
  })
  app.get('/health/live', async () => response('alive'))
  app.get('/health/ready', async (_request, reply) => {
    // Collapse concurrent probes without caching a stale success after an outage.
    checking ??= Promise.resolve().then(checkDatabase).catch(() => false).finally(() => {
      checking = undefined
    })
    if (!await checking) return reply.code(503).send(response('not_ready'))
    return response('ready')
  })
  app.setNotFoundHandler((_request, reply) => reply.code(404).send(response('not_found')))
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ApiError) {
      return reply.code(error.statusCode).send({code:error.code, message:error.message})
    }
    const status = (error as {statusCode?:number}).statusCode
    if (status === 400 || status === 413 || status === 415) {
      return reply.code(status).send({code:'INVALID_REQUEST',message:'请求格式或大小不符合要求'})
    }
    return reply.code(500).send({code:'SERVER_ERROR',message:'服务暂不可用，请稍后重试'})
  })
  return app
}
