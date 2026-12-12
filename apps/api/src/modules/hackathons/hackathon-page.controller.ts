import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));

export function renderHackathonPage(template: string, event: { id: string; title: string; tagline: string | null; description: string; bannerUrl: string | null; portraitBannerUrl: string | null }, base: string) {
  const siteName = template.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim() || 'OpenGravity';
  const url = new URL(`/hackathons/${encodeURIComponent(event.id)}`, base).href;
  const summary = (event.tagline || event.description).replace(/<[^>]*>/g, '').replace(/[#*_`>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
  let image = new URL('/images/hackathons/poster-llm.png', base).href;
  for (const candidate of [event.bannerUrl, event.portraitBannerUrl]) {
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate, base);
      if (['https:', 'http:'].includes(parsed.protocol)) { image = parsed.href; break; }
    } catch { /* fall back to a bundled, publicly accessible poster */ }
  }
  const meta = [
    ['property', 'og:type', 'website'], ['property', 'og:site_name', siteName],
    ['property', 'og:title', event.title], ['property', 'og:description', summary],
    ['property', 'og:image', image], ['property', 'og:url', url],
    ['name', 'description', summary], ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', event.title], ['name', 'twitter:description', summary], ['name', 'twitter:image', image],
  ].map(([attribute, key, value]) => `<meta data-rh="true" ${attribute}="${key}" content="${escapeHtml(value)}" />`).join('\n');
  return template
    .replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapeHtml(event.title)} · ${escapeHtml(siteName)}</title>`)
    .replace(/<meta\b[^>]*(?:property|name)=["'](?:og:[^"']+|twitter:[^"']+|description)["'][^>]*>/gi, '')
    .replace('</head>', () => `${meta}\n<link data-rh="true" rel="canonical" href="${escapeHtml(url)}" />\n</head>`);
}

/** Serve the built SPA with event metadata before any JS runs, including to chat crawlers. */
@Controller({ path: 'hackathon-pages', version: '1' })
export class HackathonPageController {
  private template?: Promise<string>;
  constructor(private readonly prisma: PrismaService) {}

  @Get(':id')
  async page(@Param('id') id: string, @Res() res: Response) {
    // 已下架活动不对外提供分享页（与列表/详情口径一致）
    const event = await this.prisma.hackathon.findFirst({
      where: { id, published: true },
      select: { id: true, title: true, tagline: true, description: true, bannerUrl: true, portraitBannerUrl: true, status: true },
    });
    if (!event) throw new NotFoundException('活动不存在');
    if (!this.template) {
      this.template = readFile(resolve(process.cwd(), 'apps/web/dist/index.html'), 'utf8')
        .catch(() => readFile(resolve(process.cwd(), '../web/dist/index.html'), 'utf8'))
        .catch((error) => { this.template = undefined; throw error; });
    }
    const base = process.env.SITE_URL || process.env.PUBLIC_URL || 'https://www.secondplanet.cc';
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.type('html').send(renderHackathonPage(await this.template, event, base));
  }
}
