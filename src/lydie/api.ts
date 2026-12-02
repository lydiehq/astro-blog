// The four calls the loader needs from Lydie's API. https://developers.lydie.co/api

export type Row = {
  id: string;
  title: string;
  properties: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type Attachment = {
  id: string;
  /** The page it was added to, or null for a file that belongs to the workspace. */
  documentId: string | null;
  filename: string;
  contentType: string;
  sha256: string;
};

export type LydieApi = ReturnType<typeof createApi>;

export function createApi({ token, url }: { token: string; url: string }) {
  async function request<T>(path: string, body?: unknown): Promise<T> {
    const response = await fetchWithRetry(`${url}/v1${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "lydie-version": "2026-11-12",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (response.ok) return (await response.json()) as T;
    throw new Error(await explain(response));
  }

  return {
    /** Every row of a collection, without the pages' text. */
    async rows(collectionId: string): Promise<Row[]> {
      const rows: Row[] = [];
      for (;;) {
        const page = await request<{ rows: Row[]; hasMore?: boolean }>(
          `/databases/${collectionId}/query`,
          { window: { offset: rows.length, limit: 200 } },
        );
        rows.push(...page.rows);
        if (!page.hasMore || page.rows.length === 0) return rows;
      }
    },

    async markdown(documentId: string): Promise<string> {
      const { body } = await request<{ body: { markdown: string } | null }>(
        `/documents/${documentId}`,
      );
      return body?.markdown ?? "";
    },

    /** The workspace's files, newest first. */
    async attachments(collectionId: string): Promise<Attachment[]> {
      const { database } = await request<{ database: { workspaceId: string } }>(
        `/databases/${collectionId}`,
      );
      const { attachments } = await request<{ attachments: Attachment[] }>(
        `/workspaces/${database.workspaceId}/attachments`,
      );
      return attachments;
    },

    /** A file's bytes. The link is signed and lasts an hour, so it is used at once and never kept. */
    async download(attachmentId: string): Promise<Uint8Array> {
      const { url: link } = await request<{ url: string }>(
        `/attachments/${attachmentId}/download-url`,
      );
      const response = await fetchWithRetry(link);
      if (!response.ok) throw new Error(await explain(response));
      return new Uint8Array(await response.arrayBuffer());
    },
  };
}

async function fetchWithRetry(url: string, init?: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const last = attempt === 4;
    try {
      const response = await fetch(url, init);
      if (last || (response.status !== 429 && response.status < 500)) return response;
      await wait(Number(response.headers.get("retry-after")) || attempt);
    } catch (error) {
      if (last) throw new Error(`Could not reach ${new URL(url).origin}`, { cause: error });
      await wait(attempt);
    }
  }
}

const wait = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000));

async function explain(response: Response): Promise<string> {
  if (response.status === 401) return "Lydie did not accept LYDIE_TOKEN. Was it revoked?";
  const body = (await response.json().catch(() => null)) as {
    error?: { message?: string };
  } | null;
  return `Lydie answered ${response.status}: ${body?.error?.message ?? response.statusText}`;
}
