import { getAccountUser, type AccountContext } from "../../lib/accounts";
import { jsonResponse } from "../../lib/shared";

export async function onRequestGet({ request, env }: AccountContext): Promise<Response> {
  const user = await getAccountUser(request, env.DB);
  return jsonResponse(user
    ? { authenticated: true, user: { username: user.username, displayName: user.display_name } }
    : { authenticated: false });
}
