import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

@Injectable()
export class TopicScionClient {
  constructor(private readonly config: ConfigService) {}

  // Only a dedicated service home is passed to the CLI. No ambient DB or JWT secrets.
  async run(args: string[]): Promise<unknown> {
    const binary = this.config.get<string>('SCION_TOPICS_BIN');
    const home = this.config.get<string>('SCION_TOPICS_HOME');
    if (!binary || !home || !isAbsolute(binary) || !isAbsolute(home)) {
      throw new ServiceUnavailableException('话题服务尚未配置');
    }
    try {
      const { stdout } = await run(binary, ['--endpoint', 'https://scion.opencsg.com', ...args, '--json'], {
        cwd: home,
        env: { HOME: home, LANG: 'en_US.UTF-8' },
        timeout: 6000,
        maxBuffer: 512 * 1024,
        encoding: 'utf8',
      });
      return JSON.parse(stdout);
    } catch {
      // execFile errors may contain private server details and command arguments.
      throw new ServiceUnavailableException('未能确认 Scion 结果，请稍后重试');
    }
  }
}
