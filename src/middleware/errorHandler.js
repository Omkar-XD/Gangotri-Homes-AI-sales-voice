"use strict";

function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    code: "NOT_FOUND",
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const statusCode =
    Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : 500;

  const isProd = process.env.NODE_ENV === "production";
  const isServerError = statusCode >= 500;

  if (isServerError) {
    console.error(
      JSON.stringify({
        event: "unhandled_http_error",
        method: req.method,
        path: req.originalUrl,
        statusCode,
        code: err?.code || "INTERNAL_ERROR",
        message: err?.message || "Unexpected error",
        stack: err?.stack || null,
      })
    );
  }

  const isSqlError = Boolean(err?.sqlState || (typeof err?.code === "string" && err.code.startsWith("ER_")));

  const payload = {
    success: false,
    code: isServerError && isSqlError ? "INTERNAL_ERROR" : err?.code || (isServerError ? "INTERNAL_ERROR" : "REQUEST_ERROR"),
    message: isServerError ? "Internal server error" : err?.message || "Request failed",
  };

  return res.status(statusCode).json(payload);
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
