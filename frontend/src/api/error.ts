/** What every API function throws, on the mock and on the server. status 0 = the server couldn't be reached. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  constructor(message: string, status = 400, code = 'bad_request') {
    super(message)
    this.status = status
    this.code = code
  }
}
