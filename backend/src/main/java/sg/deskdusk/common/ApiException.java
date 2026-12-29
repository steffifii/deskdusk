package sg.deskdusk.common;

import org.springframework.http.HttpStatus;

/** An error the user should see. Same messages and codes as the frontend's mock API. */
public class ApiException extends RuntimeException {

  private final HttpStatus status;
  private final String code;

  public ApiException(HttpStatus status, String code, String message) {
    super(message);
    this.status = status;
    this.code = code;
  }

  public static ApiException forbidden(String message) {
    return new ApiException(HttpStatus.FORBIDDEN, "forbidden", message);
  }

  /** The request itself is wrong. */
  public static ApiException invalid(String message) {
    return new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "bad_request", message);
  }

  /** The request was fine, but things have changed or don't allow it. */
  public static ApiException conflict(String code, String message) {
    return new ApiException(HttpStatus.CONFLICT, code, message);
  }

  public static ApiException notFound(String message) {
    return new ApiException(HttpStatus.NOT_FOUND, "not_found", message);
  }

  public HttpStatus status() {
    return status;
  }

  public String code() {
    return code;
  }
}
