/**
 * An error the API reports on purpose. Services throw it; only the error middleware turns it
 * into a response, so status codes and the envelope live in one place.
 */
export class AppError extends Error {
  /**
   * @param {number} status HTTP status
   * @param {string} code stable machine-readable code from SPEC section 4
   * @param {string} message safe to show to the client
   * @param {{ path: string, message: string }[]} [details]
   * @param {Record<string, unknown>} [extra] more fields for the error envelope, such as `current` on VERSION_CONFLICT
   */
  constructor(status, code, message, details = [], extra = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.extra = extra;
  }
}
