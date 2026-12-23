export class CircleAccessError extends Error {}

// Only named exceptions raised by the room functions are client-facing codes.
export function throwCircleError(error: unknown): never {
  if (error instanceof Error && "code" in error && error.code === "P0001"
    && /^circle_[a-z_]+$/.test(error.message)) {
    throw new CircleAccessError(error.message);
  }
  throw error;
}
