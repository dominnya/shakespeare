declare module "#app" {
  interface PageMeta {
    /** Who may open the page, see `middleware/auth.global.ts` */
    auth?: "user" | "admin" | "guest" | "public";
  }
}

export {};
