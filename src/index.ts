type Env = {
  DB: D1Database;
};

type FeedbackPayload = {
  category?: unknown;
  message?: unknown;
  text?: unknown;
  version?: unknown;
};

type FeedbackCategory = "bug" | "idee" | "autre";

// Published versions of the app send these fields in a single text body.
const legacyFeedback =
  /^(Bug|Idée|Autre) - ([\s\S]+)\n\nversion ([^\r\n]+)\n([^\r\n]+)$/;

function parseCategory(value: unknown): FeedbackCategory | undefined {
  switch (typeof value === "string" ? value.trim().toLowerCase() : value) {
    case "bug":
      return "bug";
    case "idee":
    case "idée":
    case "idea":
      return "idee";
    case "autre":
    case "other":
      return "autre";
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": "*",
    },
  });

export default {
  async fetch(request, env: Env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "Content-Type",
        },
      });
    }

    if (request.method !== "POST") {
      return json({ error: "Use POST." }, 405);
    }

    const raw = await request.text();
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = raw;
    }

    const fields =
      typeof payload === "object" && payload !== null
        ? (payload as FeedbackPayload)
        : {};
    const message =
      fields.message ?? (typeof payload === "string" ? payload : String(fields.text ?? ""));
    if (typeof message !== "string") {
      return json({ error: "Body must contain text." }, 400);
    }

    const legacy =
      fields.message === undefined && fields.category === undefined && fields.version === undefined
        ? legacyFeedback.exec(message.trim())
        : null;
    const text = (legacy?.[2] ?? message).trim();
    if (!text) return json({ error: "Body must contain text." }, 400);

    const category = parseCategory(fields.category ?? legacy?.[1] ?? "autre");
    if (!category) return json({ error: "Category must be bug, idee or autre." }, 400);

    const version = fields.version ?? legacy?.[3] ?? null;
    if (version !== null && typeof version !== "string") {
      return json({ error: "Version must be text." }, 400);
    }

    const userAgent = legacy?.[4]?.trim() || request.headers.get("user-agent");
    const receivedAt = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO feedback (category, text, scolup_version, user_agent, received_at)
       VALUES (?1, ?2, ?3, ?4, ?5)`,
    )
      .bind(category, text, version?.trim() || null, userAgent, receivedAt)
      .run();

    return json({ ok: true, text, received_at: receivedAt }, 201);
  },
} satisfies ExportedHandler<Env>;
