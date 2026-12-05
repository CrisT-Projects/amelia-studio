/**
 * Detects whether the app is running in a `dev-` preview/staging branch
 * (e.g. GitHub branch `dev-main` deployed as a Vercel Preview).
 * Never active in Production (`main`).
 */
export interface RuntimeEnvInfo {
  isDevEnvironment: boolean;
  branchName: string;
}

export function getRuntimeEnvInfo(): RuntimeEnvInfo {
  const vercelEnv = process.env.VERCEL_ENV; // "production" | "preview" | "development"
  const gitBranch =
    process.env.VERCEL_GIT_COMMIT_REF ||
    process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF ||
    "";
  const explicitAppEnv = (process.env.NEXT_PUBLIC_APP_ENV || "").toLowerCase();

  // Never show dev indicator on production builds
  if (vercelEnv === "production") {
    return { isDevEnvironment: false, branchName: gitBranch || "main" };
  }

  const isDev =
    explicitAppEnv === "dev" ||
    explicitAppEnv === "development" ||
    gitBranch.toLowerCase().startsWith("dev-") ||
    vercelEnv === "preview";

  return {
    isDevEnvironment: isDev,
    branchName: gitBranch || (isDev ? "dev-main" : "main"),
  };
}
