/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Only for an API on another origin; the default is same-origin `/api`. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
