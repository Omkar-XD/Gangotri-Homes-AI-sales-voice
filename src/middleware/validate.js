"use strict";

/**
 * Express middleware factory for Zod validation of request body, query, or params.
 *
 * @param {object} schemas - { body?: ZodType, query?: ZodType, params?: ZodType }
 */
function validateRequest(schemas = {}) {
  return (req, res, next) => {
    const issues = [];

    for (const source of ["params", "query", "body"]) {
      const schema = schemas[source];
      if (!schema) continue;

      const result = schema.safeParse(req[source] ?? {});
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({
            location: source,
            field: issue.path.join(".") || source,
            message: issue.message,
          });
        }
      } else {
        req[`validated${source.charAt(0).toUpperCase()}${source.slice(1)}`] = result.data;
        if (source === "body") {
          req.body = result.data;
        }
      }
    }

    if (issues.length > 0) {
      return res.status(400).json({
        success: false,
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: issues,
      });
    }

    return next();
  };
}

module.exports = {
  validateRequest,
};
