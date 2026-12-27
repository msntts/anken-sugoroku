import type { GameApi } from "@anken/core";
import { createHttpApi } from "@anken/core/http-client";
import { createDemoApi } from "./demo.ts";

export const isDemo = import.meta.env.MODE === "demo";

/** 画面がどこにつながるかを決めるのは、ここだけ */
export const createApi = (): Promise<GameApi> => (isDemo ? createDemoApi() : Promise.resolve(createHttpApi()));
