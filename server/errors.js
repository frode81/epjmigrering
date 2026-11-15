export class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
export const bad = (msg) => new HttpError(400, msg, 'bad_request');
export const conflict = (msg) => new HttpError(409, msg, 'conflict');
