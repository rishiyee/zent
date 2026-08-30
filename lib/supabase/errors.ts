export function isInvalidJwtError(error: unknown) {
  if (!error || typeof error !== "object") return false
  const candidate = error as { code?: unknown; message?: unknown }
  return (
    candidate.code === "PGRST303" ||
    (typeof candidate.message === "string" && candidate.message.includes("JWT issued at future"))
  )
}
