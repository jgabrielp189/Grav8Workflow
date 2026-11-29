export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function request<T>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (options?.signal?.aborted) cancel();
  else options?.signal?.addEventListener("abort", cancel, { once: true });
  const timeout = window.setTimeout(
    cancel,
    options?.method === "POST" ? 20000 : 8000,
  );
  try {
    const headers = new Headers(options?.headers);
    if (
      options?.method &&
      !["GET", "HEAD", "OPTIONS"].includes(options.method.toUpperCase())
    ) {
      const csrf = await fetch("/api/auth/csrf", {
        signal: controller.signal,
        credentials: "same-origin",
      });
      if (!csrf.ok)
        throw new Error(
          "Não foi possível iniciar a operação com segurança. Atualize a página.",
        );
      headers.set("X-CSRF-TOKEN", (await csrf.json()).token);
      if (options.body) headers.set("Content-Type", "application/json");
    }
    const response = await fetch(url, {
      ...options,
      headers,
      credentials: "same-origin",
      signal: controller.signal,
    });
    const body = await response.json().catch((error) => {
      if (controller.signal.aborted) throw error;
      return null;
    });
    if (!response.ok) {
      if (
        response.status === 401 &&
        !["/api/auth/login", "/api/auth/codigo/entrar"].includes(url)
      )
        window.dispatchEvent(new Event("grav8:unauthorized"));
      const fields = body?.errors
        ? Object.values(body.errors).flat().join(" ")
        : "";
      throw new ApiError(
        fields ||
          body?.detail ||
          body?.title ||
          (response.status === 403
            ? "Você não tem permissão para esta operação."
            : "Não foi possível concluir a operação. Tente novamente."),
        response.status,
      );
    }
    if (!body)
      throw new Error(
        "Resposta inválida da API. Verifique se o backend está atualizado.",
      );
    return body as T;
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    if (controller.signal.aborted)
      throw new Error(
        "A API demorou para responder. Tente novamente. Se estava criando um chamado, consulte a lista antes de reenviar.",
      );
    if (error instanceof TypeError)
      throw new Error(
        "Não foi possível conectar à API. Verifique a conexão. Se estava criando um chamado, consulte a lista antes de reenviar.",
      );
    throw error;
  } finally {
    window.clearTimeout(timeout);
    options?.signal?.removeEventListener("abort", cancel);
  }
}
