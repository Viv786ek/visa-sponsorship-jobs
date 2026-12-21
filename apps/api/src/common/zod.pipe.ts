import { BadRequestException, PipeTransform } from '@nestjs/common';
import { type ZodTypeAny, z } from 'zod';
import { cleanDeep } from './text';

/** Web links only. Plain `z.string().url()` also accepts `javascript:`, which is unsafe to render as a link. */
export const HttpUrl = z
  .string()
  .url()
  .max(2000)
  .refine((u) => /^https?:\/\//i.test(u), 'Must be an http(s) link');

/** Validates a request body/query against a zod schema shared with the frontend. */
export class ZodPipe<S extends ZodTypeAny> implements PipeTransform<unknown, z.infer<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.infer<S> {
    const result = this.schema.safeParse(cleanDeep(value));
    if (!result.success) {
      throw new BadRequestException({
        message: 'Validation failed',
        errors: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    return result.data;
  }
}
