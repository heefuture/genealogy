import Fastify from 'fastify'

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
  app.setErrorHandler((_error, _request, reply) => reply.code(500).send(response('error')))
  return app
}
