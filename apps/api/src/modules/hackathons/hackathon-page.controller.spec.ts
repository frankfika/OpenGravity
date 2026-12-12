import { renderHackathonPage } from './hackathon-page.controller';

describe('activity share HTML', () => {
  const template = '<html><head><title>Site</title><meta property="og:title" content="Site" /><meta name="description" content="generic" /></head><body><div id="root"></div><script src="/assets/app.js"></script></body></html>';
  const event = { id: 'h1', title: 'Build "AI" <script>x</script>', tagline: 'A & B', description: '', bannerUrl: '/images/event.png', portraitBannerUrl: null };
  it('renders event-specific absolute metadata while preserving the SPA entrypoint', () => {
    const html = renderHackathonPage(template, event, 'https://www.secondplanet.cc');
    expect(html).toContain('content="Build &quot;AI&quot; &lt;script&gt;x&lt;/script&gt;"');
    expect(html).toContain('content="https://www.secondplanet.cc/images/event.png"');
    expect(html).toContain('content="https://www.secondplanet.cc/hackathons/h1"');
    expect(html.match(/property="og:title"/g)).toHaveLength(1);
    expect(html).toContain('<script src="/assets/app.js"></script>');
    expect(html).not.toContain('<script>x</script>');
  });
  it('keeps the site brand in the page title and sharing metadata', () => {
    const html = renderHackathonPage(template.replace('Site', 'OpenGravity'), event, 'https://www.secondplanet.cc');
    expect(html).toContain(' · OpenGravity</title>');
    expect(html).toContain('property="og:site_name" content="OpenGravity"');
    expect(html).not.toContain('SecondPlanet');
    expect(renderHackathonPage(template, event, 'https://example.com')).toContain(' · Site</title>');
  });

  it('falls back to a raster poster for a missing or unsafe cover', () => {
    expect(renderHackathonPage(template, { ...event, bannerUrl: 'javascript:alert(1)' }, 'https://example.com')).toContain('https://example.com/images/hackathons/poster-llm.png');
  });
});
