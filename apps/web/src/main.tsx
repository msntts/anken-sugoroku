import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createApi } from "./api/index.ts";
import { App } from "./ui/App.tsx";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);
createApi().then(
  (api) => root.render(<StrictMode><App api={api} /></StrictMode>),
  (error: unknown) => root.render(<p className="fatal">始められませんでした。{String(error)}</p>),
);
