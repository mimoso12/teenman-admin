import { auditedAction, body, endpoint, HttpError, uuid } from "@/lib/server";
export async function POST(req: Request) {
  return endpoint(req, async (user) => {
    const { title, message, requestId } = await body(req);
    if (
      typeof title !== "string" ||
      typeof message !== "string" ||
      !title.trim() ||
      title.trim().length > 100 ||
      !message.trim() ||
      message.trim().length > 1000 ||
      !uuid(requestId)
    )
      throw new HttpError(
        400,
        "Informe título (até 100 caracteres), mensagem (até 1.000) e identificador válido.",
      );
    return auditedAction(user, "announcement.send", null, {
      title: title.trim(),
      message: message.trim(),
      request_id: requestId,
    });
  });
}
