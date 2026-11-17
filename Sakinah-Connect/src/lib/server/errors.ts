import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const unauthenticated = (msg = "Please sign in to continue.") => new AppError(401, "unauthenticated", msg);
export const forbidden = (msg = "You do not have permission to do that.", code = "forbidden", details?: unknown) =>
  new AppError(403, code, msg, details);
export const notFound = (what = "Record") => new AppError(404, "not_found", `${what} was not found.`);
export const invalid = (msg: string, details?: unknown, code = "validation_error") =>
  new AppError(422, code, msg, details);
export const conflict = (msg: string, code = "conflict", details?: unknown) => new AppError(409, code, msg, details);
export const temporary = (msg = "Temporary failure. Please retry.") => new AppError(503, "temporary_failure", msg);

export function fromZod(err: ZodError): AppError {
  const fields: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join(".") || "_";
    if (!fields[key]) fields[key] = issue.message;
  }
  const first = err.issues[0];
  const msg =
    first?.code === "unrecognized_keys"
      ? `Field not allowed: ${(first as { keys: string[] }).keys.join(", ")}`
      : first?.message || "Invalid input";
  return new AppError(422, "validation_error", msg, { fields });
}

/** Parse input with a zod schema; throws a 422 AppError with per-field messages. */
export function parse<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: ZodError } }, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw fromZod(r.error);
  return r.data;
}
