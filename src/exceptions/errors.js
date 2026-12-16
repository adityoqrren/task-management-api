// utils/errors.js
import AppError from "./AppError.js";

export class BadRequestError extends AppError {
  constructor(message = "Bad Request") {
    super(message, 400);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized") {
    super(message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Forbidden", code = undefined) {
    super(message, 403, code);
  }
}

export class CommentEditWindowExpiredError extends ForbiddenError {
  constructor(message = "The comment editing period has expired.") {
    super(message, "COMMENT_EDIT_WINDOW_EXPIRED");
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not Found") {
    super(message, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Conflict") {
    super(message, 409);
  }
}

export class InternalServerError extends AppError {
  constructor(message = "Internal Server Error") {
    super(message, 500);
  }
}
