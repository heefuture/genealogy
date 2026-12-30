// Only the isolated PostgreSQL harness imports this module. The API image excludes it.
import {buildApi as createApi} from '../src/api.js'
import {textReviewer} from '../src/text-review.js'

export function buildApi(...args:Parameters<typeof createApi>){
  const [pool,migrations,provider,photos,memory,text]=args
  return createApi(pool,migrations,provider,photos,memory,text??textReviewer({TEXT_REVIEW:'local-fixtures'},'127.0.0.1'))
}
