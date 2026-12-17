import { z } from "zod";

// Small value shapes shared by the config schemas.

export const apiPath = z.string().regex(/^\/[a-z0-9/_-]*$/, "a path like /send-template/");
export const key = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "a JSON key");
