package sg.deskdusk.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

/** Every error has the same shape: message, code and status. Unexpected ones are logged, never shown. */
@RestControllerAdvice
class ErrorHandler {

  private static final Logger log = LoggerFactory.getLogger(ErrorHandler.class);

  @ExceptionHandler
  ResponseEntity<ErrorBody> handle(Exception e) {
    if (e instanceof ApiException api) return body(api.status(), api.code(), api.getMessage());
    if (e instanceof HttpMessageNotReadableException || e instanceof MethodArgumentTypeMismatchException) {
      return body(HttpStatus.BAD_REQUEST, "bad_request", "That request isn't valid.");
    }
    if (e instanceof ErrorResponse known && known.getStatusCode().is4xxClientError()) {
      boolean missing = known.getStatusCode().isSameCodeAs(HttpStatus.NOT_FOUND);
      return body(known.getStatusCode(), missing ? "not_found" : "bad_request", missing ? "Not found." : "That request isn't valid.");
    }
    if (e instanceof DataIntegrityViolationException || e instanceof ConcurrencyFailureException) {
      // the database's own rules are the last safety net; nothing was saved
      log.warn("Refused by the database: {}", e.getMessage());
      return body(HttpStatus.CONFLICT, "conflict", "Something changed at the same moment. Please check and try again.");
    }
    log.error("Unexpected error", e);
    return body(HttpStatus.INTERNAL_SERVER_ERROR, "internal", "Something went wrong. Please try again.");
  }

  private static ResponseEntity<ErrorBody> body(HttpStatusCode status, String code, String message) {
    return ResponseEntity.status(status).body(new ErrorBody(message, code, status.value()));
  }
}
