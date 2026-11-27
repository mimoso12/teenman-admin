import { auditedAction, body, endpoint, HttpError, uuid } from "@/lib/server";
export async function POST(req: Request) {
  return endpoint(req, async (user) => {
    const { id, action } = await body(req);
    if (!uuid(id) || !["delete", "ban", "dismiss"].includes(action))
      throw new HttpError(400, "Ação de moderação inválida.");
    return auditedAction(user, `report.${action}`, id);
  });
}
