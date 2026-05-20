declare module "hpp" {
  import type { RequestHandler } from "express";

  type Options = {
    checkBody?: boolean;
    checkQuery?: boolean;
    whitelist?: string[];
  };

  function hpp(options?: Options): RequestHandler;

  export = hpp;
}
