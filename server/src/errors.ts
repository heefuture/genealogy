// Only deliberate application messages are safe to send to the mini program.
export class ApiError extends Error {
  constructor(readonly statusCode: number, readonly code: string, message: string) {
    super(message)
  }
}
