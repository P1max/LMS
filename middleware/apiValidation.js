'use strict';

const { parseId, validatePayload } = require('../utils/validation');

function validateResourceId(resourceName) {
  return (req, res, next) => {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: resourceName + ' ID must be a positive integer' });
    }

    res.locals.resourceId = id;
    return next();
  };
}

function validateBody(schema, options) {
  return (req, res, next) => {
    const error = validatePayload(req.body, schema, options);
    if (error) {
      return res.status(400).json({ error });
    }

    return next();
  };
}

module.exports = { validateResourceId, validateBody };
