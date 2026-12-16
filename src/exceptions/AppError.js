// utils/AppError.js
export default class AppError extends Error {
  constructor(message, statusCode, code = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true; // penanda error yang memang kita buat sendiri
    if (code) {
      this.code = code;
    }

    Error.captureStackTrace(this, this.constructor);
  }
}
