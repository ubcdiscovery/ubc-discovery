import type { TLiteral, TUnion } from "@sinclair/typebox";
import { t } from "elysia";

type Literals<Values extends readonly string[]> = {
  -readonly [Index in keyof Values]: TLiteral<Values[Index]>;
};

/**
 * `t.Union` of `t.Literal`s whose static type keeps each value, for Eden clients.
 * Built from a `.map()`, `t.Union` would type the field as a plain string.
 * (`t.UnionEnum` types it well but fills a missing optional field with its first value.)
 */
export function literalUnion<const Values extends readonly [string, ...string[]]>(
  values: Values,
): TUnion<Literals<Values>> {
  return t.Union(values.map((value) => t.Literal(value))) as unknown as TUnion<Literals<Values>>;
}
