// Server-side configuration hint only. The provider may still reject a request.
export function isAiConfigured() {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}
