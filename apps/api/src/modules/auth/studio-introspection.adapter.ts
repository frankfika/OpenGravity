import { request } from 'node:https';
import type { IncomingMessage } from 'node:http';
import {
  isOpaqueStudioToken, StudioIntrospection, validStudioClaims, type StudioCapabilities, type StudioToken,
} from './studio-access';

export interface StudioIntrospectionOptions {
  issuer: string;
  audience: string;
  clientId: string; // Public Studio client named in the token.
  introspectionUrl: string;
  basicUsername: string; // Confidential resource server registered with the AS.
  basicPassword: string;
  ca?: string;
  resolveUserId: (issuer: string, subject: string) => Promise<string | null>;
  capabilities?: StudioCapabilities;
  timeoutMs?: number;
}

const maxResponseBytes = 64 * 1024;

function httpsUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error('Invalid Studio HTTPS registration');
  }
  return url;
}

function formComponent(value: string): string {
  return new URLSearchParams([['', value]]).toString().slice(1);
}

// Explicit resource-server registration only. Never discover an endpoint from a request or token.
export class HttpsStudioIntrospectionAdapter extends StudioIntrospection {
  readonly issuer: string;
  readonly audience: string;
  readonly clientId: string;
  declare readonly capabilities?: Readonly<StudioCapabilities>;
  readonly #endpoint: URL;
  readonly #authorization: string;
  readonly #ca?: string;
  readonly #timeoutMs: number;
  readonly #resolveUserId: StudioIntrospectionOptions['resolveUserId'];

  constructor(options: StudioIntrospectionOptions) {
    super();
    if (httpsUrl(options.issuer).search ||
        ![options.audience, options.clientId, options.basicUsername, options.basicPassword]
          .every(value => typeof value === 'string' && value.trim().length > 0) ||
        typeof options.resolveUserId !== 'function') {
      throw new Error('Invalid Studio introspection registration');
    }
    this.issuer = options.issuer;
    this.audience = options.audience;
    this.clientId = options.clientId;
    this.#endpoint = httpsUrl(options.introspectionUrl);
    this.#timeoutMs = options.timeoutMs ?? 3000;
    if (!Number.isSafeInteger(this.#timeoutMs) || this.#timeoutMs <= 0 || this.#timeoutMs > 10_000) {
      throw new Error('Invalid Studio introspection timeout');
    }
    const credentials = formComponent(options.basicUsername) + ':' + formComponent(options.basicPassword);
    this.#authorization = 'Basic ' + Buffer.from(credentials).toString('base64');
    this.#ca = options.ca;
    this.#resolveUserId = options.resolveUserId;
    if (options.capabilities) this.capabilities = Object.freeze({ ...options.capabilities });
  }

  private async query(token: string): Promise<unknown> {
    const body = new URLSearchParams({ token, token_type_hint: 'access_token' }).toString();
    // node:https sends one request and never follows redirects. The deadline covers the body too.
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      const req = request(this.#endpoint, {
        method: 'POST', agent: false, ca: this.#ca, rejectUnauthorized: true, minVersion: 'TLSv1.2',
        signal: AbortSignal.timeout(this.#timeoutMs), maxHeaderSize: 16 * 1024,
        headers: {
          authorization: this.#authorization, accept: 'application/json',
          'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(body),
        },
      }, resolve);
      req.on('error', reject);
      req.on('close', () => reject(new Error('Studio introspection connection closed')));
      req.end(body);
    });
    try {
      if (response.statusCode !== 200 ||
          response.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        throw new Error('Invalid Studio introspection response');
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of response) {
        size += chunk.length;
        if (size > maxResponseBytes) throw new Error('Oversized Studio introspection response');
        chunks.push(chunk);
      }
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    } finally {
      response.destroy();
    }
  }

  async introspect(token: string): Promise<StudioToken | null> {
    if (!isOpaqueStudioToken(token)) return null;
    try {
      const claims = await this.query(token);
      if (!validStudioClaims(claims, this)) return null;
      const boundUserId = await this.#resolveUserId(claims.iss, claims.sub);
      if (typeof boundUserId !== 'string' || !boundUserId.trim()) return null;
      const { active, token_use, iss, aud, client_id, exp, sub, sid, scope } = claims;
      return { active, token_use, iss, aud, client_id, exp, sub, sid, scope, boundUserId };
    } catch {
      throw new Error('Studio introspection unavailable');
    }
  }
}
