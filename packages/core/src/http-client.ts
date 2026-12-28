import { GameError, type ImageKind } from "./model.ts";
import type { GameApi } from "./ports.ts";

type Fetch = (path: string, init?: RequestInit) => Response | Promise<Response>;

/** 境目①の本番側：HTTP で API を呼ぶ */
export function createHttpApi(fetcher: Fetch = (path, init) => fetch(path, init)): GameApi {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const binary = body instanceof Uint8Array;
    let response: Response;
    try {
      response = await fetcher(`/api${path}`, {
        method,
        headers: body === undefined ? {} : { "content-type": binary ? "application/octet-stream" : "application/json" },
        body: body === undefined ? undefined : binary ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body),
      });
    } catch {
      throw new Error("サーバーにつながりません。起動しているか確かめてください");
    }
    if (response.ok) return (response.status === 204 ? undefined : await response.json()) as T;
    const error = (await response.json().catch(() => null)) as { kind?: GameError["kind"]; message?: string } | null;
    if (error?.kind && error.message) throw new GameError(error.kind, error.message);
    throw new Error("サーバーで問題が起きました。時間をおいて、もう一度試してください");
  }
  const id = encodeURIComponent;

  return {
    getBoard: (year) => call("GET", year === undefined ? "/board" : `/board?year=${year}`),
    addPiece: (year, input) => call("POST", `/years/${year}/pieces`, input),
    updatePiece: (pieceId, input) => call("PUT", `/pieces/${id(pieceId)}`, input),
    movePiece: (pieceId, toSquareId) => call("POST", `/pieces/${id(pieceId)}/move`, { toSquareId }),
    deletePiece: (pieceId) => call("DELETE", `/pieces/${id(pieceId)}`),
    getHistory: (pieceId) => call("GET", `/pieces/${id(pieceId)}/history`),
    editComment: (historyId, comment) => call("PUT", `/histories/${id(historyId)}/comment`, { comment }),
    deleteHistory: (historyId) => call("DELETE", `/histories/${id(historyId)}`),
    startNextYear: async (input) => (await call<{ year: number }>("POST", "/years", input)).year,
    carryOver: (pieceId) => call("POST", `/pieces/${id(pieceId)}/carry-over`),
    listImages: (kind: ImageKind) => call("GET", `/images?kind=${kind}`),
    registerImage: (year, kind, name, bytes) => call("POST", `/years/${year}/images?kind=${kind}&name=${id(name)}`, bytes),
    imageUrl: (imageId) => `/api/images/${id(imageId)}`,
    subscribe(onChange) {
      const events = new EventSource("/api/events");
      // open はつなぎ直したときにも来る。切れていた間の変更を取りこぼさないよう、そこでも知らせる
      events.addEventListener("open", onChange);
      events.addEventListener("changed", onChange);
      return () => events.close();
    },
  };
}
