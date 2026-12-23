type InstagramLoginMode = "instagram" | "unified";

export function instagramApiOrigin(mode: InstagramLoginMode = "instagram"): string {
  return mode === "unified" ? "https://graph.facebook.com" : "https://graph.instagram.com";
}

export type SocialDestination =
  | { platform: "instagram"; token: string; accountId: string; apiVersion: string; loginMode?: InstagramLoginMode }
  | { platform: "threads"; token: string; accountId: string }
  | { platform: "x"; token: string };

export function socialDestinations(env: Record<string, string | undefined>): SocialDestination[] {
  const result: SocialDestination[] = [];
  const instagramId = env.INSTAGRAM_ACCOUNT_ID?.trim();
  const instagramVersion = env.INSTAGRAM_API_VERSION?.trim();
  const instagramToken = env.INSTAGRAM_ACCESS_TOKEN?.trim();
  const loginMode = env.INSTAGRAM_LOGIN_MODE?.trim() || "instagram";
  if (instagramId && /^\d+$/.test(instagramId) && instagramVersion && /^v\d+\.\d+$/.test(instagramVersion) && instagramToken &&
    (loginMode === "instagram" || loginMode === "unified")) {
    result.push({ platform: "instagram", accountId: instagramId, apiVersion: instagramVersion, token: instagramToken, loginMode });
  }
  const threadsId = env.THREADS_ACCOUNT_ID?.trim();
  const threadsToken = env.THREADS_ACCESS_TOKEN?.trim();
  if (threadsId && /^\d+$/.test(threadsId) && threadsToken) {
    result.push({ platform: "threads", accountId: threadsId, token: threadsToken });
  }
  const xToken = env.X_USER_ACCESS_TOKEN?.trim();
  if (xToken) result.push({ platform: "x", token: xToken });
  return result;
}
