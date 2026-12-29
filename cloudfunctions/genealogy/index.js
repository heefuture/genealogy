'use strict'
const cloud = require('wx-server-sdk')
const { createHandler } = require('./handler')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

// Resolve identity afresh on each invocation, including warm instances.
exports.main = createHandler(() => cloud.getWXContext())
