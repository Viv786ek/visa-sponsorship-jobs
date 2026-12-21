import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from './env';

/** Typed wrapper so callers get `Env` keys and value types instead of `any`. */
@Injectable()
export class AppConfig {
  constructor(private readonly config: ConfigService<Env, true>) {}

  get<K extends keyof Env>(key: K): Env[K] {
    return this.config.get(key, { infer: true });
  }

  /** Where browsers reach this API. */
  get apiUrl(): string {
    return (this.get('API_PUBLIC_URL') ?? this.get('RENDER_EXTERNAL_URL') ?? `http://localhost:${this.get('PORT')}`).replace(/\/+$/, '');
  }

  get isProd(): boolean {
    return this.get('NODE_ENV') === 'production';
  }
}
