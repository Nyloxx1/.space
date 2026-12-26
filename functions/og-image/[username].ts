import { handleOgImageRequest } from "../og-image";
import type { AppEnvironment } from "../lib/shared";

interface OgUsernameContext {
  request: Request;
  env: AppEnvironment;
  params: { username?: string | string[] };
}

export async function onRequestGet(context: OgUsernameContext): Promise<Response> {
  return handleOgImageRequest(context);
}
