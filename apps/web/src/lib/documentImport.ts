import { wordArchive } from './wordArchive';
import { markdownSummary } from './markdownSummary';

export type ClipboardDocument = { html: string; files: File[]; rtf?: string };
export type DocumentSource = File | ClipboardDocument;
export class ImportError extends Error {}
export interface ImportOptions {
  plain?: boolean;
  upload?: (file: File) => Promise<string>;
  signal?: AbortSignal;
}
const MB = 1024 * 1024;
const types: Record<string, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};
const escapeText = (s: string) => s.replace(/[\\[\]*_`]/g, '\\$&');
const prop = (el: Element, name: string) =>
  Array.from(el.attributes).find((a) => a.localName === name)?.value || '';
const child = (el: Element | undefined, name: string) =>
  el && Array.from(el.children).find((c) => c.localName === name);
const enabled = (el?: Element) => el && !['false', '0', 'off'].includes(prop(el, 'val'));
const join = async (nodes: Iterable<Node>, fn: (n: Node) => Promise<string>) => {
  let text = '';
  for (const node of nodes) text += await fn(node);
  return text;
};

// Word on Windows can put only file:// placeholders in HTML, with the bytes in RTF.
function rtfPictures(rtf: string) {
  const pictures: File[] = [];
  for (const part of rtf.split('{\\pict').slice(1, 25)) {
    const format = part.match(/\\(png|jpeg)blip/);
    if (!format) continue;
    const hex = part
      .slice(0, part.indexOf('}'))
      .replace(/\s/g, '')
      .match(/(?:89504e470d0a1a0a|ffd8ff)[0-9a-f]+$/i)?.[0];
    if (!hex || hex.length > 16 * MB || hex.length % 2) continue;
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    pictures.push(new File([bytes], 'word.' + format[1], { type: types[format[1]] }));
  }
  return pictures;
}

export async function importDocument(source: DocumentSource, options: ImportOptions = {}) {
  let root: Node;
  let archive: Awaited<ReturnType<typeof wordArchive>> | undefined;
  let files: File[] = [];
  let rtf = '';
  if (source instanceof File) {
    if (!source.size || source.size > 20 * MB) throw new ImportError('请选择 20 MB 以内的非空文档');
    if (/\.(md|txt)$/i.test(source.name)) {
      if (source.size > MB) throw new ImportError('文稿过长，请拆分后导入');
      const text = (await source.text()).trim();
      if (!text || text.includes('\0')) throw new ImportError('请使用 UTF-8 编码的文稿');
      return { text, missing: 0 };
    }
    if (!/\.docx$/i.test(source.name))
      throw new ImportError('请选择 .docx、.md 或 .txt 文件，旧版 Word 请先另存为 .docx');
    try {
      archive = await wordArchive(source);
      root = archive.document.documentElement;
    } catch {
      throw new ImportError('无法打开文档，请确认是未加密的 .docx 且单张图片不超过 8 MB');
    }
  } else {
    if (source.html.length > 30 * MB) throw new ImportError('剪贴板内容过大，请直接导入 .docx');
    // Template contents live in an inert document. Never mount clipboard HTML.
    const template = document.createElement('template');
    template.innerHTML = source.html;
    root = template.content;
    files = source.files.filter((f) => f.type.startsWith('image/'));
    rtf = source.rtf || '';
    if (!files.length && rtf && rtf.length < 40 * MB && options.upload) files = rtfPictures(rtf);
  }
  let missing = 0,
    index = 0,
    total = 0;
  const uploaded = new Map<string, string>();
  const plain = options.plain;
  const word = !!archive;
  const image = async (src: string, alt: string) => {
    index++;
    if (index > 24) throw new ImportError('单次最多导入 24 张图片，请拆分文稿');
    const label = alt.replace(/[\r\n]+/g, ' ').slice(0, 100) || '插图 ' + index;
    const placeholder = () => {
      missing++;
      return '【' + label + ' · 待补图】';
    };
    if (plain) return placeholder();
    let url = uploaded.get(src);
    if (!url && /^https:\/\/[^\s<>]+$/i.test(src)) url = src;
    if (!url) {
      if (!options.upload) return placeholder();
      let file: File | undefined;
      if (archive) {
        const path = src.replace(/^\/word\//, '');
        const ext = path.split('.').pop()?.toLowerCase() || '';
        if (!/^media\/[^/\\]+$/.test(path) || !Object.hasOwn(types, ext)) return placeholder();
        file = new File([await archive.read('word/' + path)], path.slice(6), { type: types[ext] });
      } else if (/^data:image\/(png|jpeg|webp);base64,/i.test(src)) {
        const [header, body] = src.split(',');
        const bytes = Uint8Array.from(atob(body), (s) => s.charCodeAt(0));
        file = new File([bytes], 'paste-' + index, { type: header.slice(5, header.indexOf(';')) });
      } else file = files.shift();
      if (!file || !Object.values(types).includes(file.type)) return placeholder();
      total += file.size;
      if (!file.size || file.size > 8 * MB || total > 32 * MB)
        throw new ImportError('请压缩文档图片，单张不超过 8 MB，合计不超过 32 MB');
      options.signal?.throwIfAborted();
      try {
        url = await options.upload(file);
      } catch {
        throw new ImportError('第 ' + index + ' 张图片上传失败，原文已保留，请重试');
      }
      if (src) uploaded.set(src, url);
    }
    return '![' + escapeText(label) + '](<' + url.replace(/>/g, '%3E') + '>)';
  };
  const link = (url: string, label: string) =>
    !plain && /^https?:\/\/[^\s<>]+$/i.test(url) ? '[' + label + '](<' + url + '>)' : label;
  let visited = 0;
  async function render(node: Node, depth = 0): Promise<string> {
    if (++visited > 100000 || depth > 90) throw new ImportError('排版过于复杂，请拆分后导入');
    if (node.nodeType === Node.TEXT_NODE) {
      if (word) return '';
      const s = (node.textContent || '').replace(/\s+/g, ' ');
      return plain ? s : escapeText(s);
    }
    if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return '';
    const el = node as Element;
    const tag = el.localName || '';
    const children = () => join(node.childNodes, (n) => render(n, depth + 1));
    if (
      [
        'script',
        'style',
        'iframe',
        'object',
        'head',
        'noscript',
        'del',
        'instrText',
        'Fallback',
        'rPr',
        'pPr',
        'o:p',
      ].includes(tag)
    )
      return '';
    if (tag === 't' && word) return plain ? el.textContent || '' : escapeText(el.textContent || '');
    if (tag === 'br' || tag === 'cr') return '  \n';
    if (tag === 'tab') return '\t';
    if (tag === 'img' || tag === 'v:imagedata') return image(prop(el, 'src'), prop(el, 'alt'));
    if (word && (tag === 'blip' || tag === 'imagedata')) {
      const id = prop(el, 'embed') || prop(el, 'id') || prop(el, 'link');
      const picture = el.closest('drawing, pict') || el.parentElement;
      const meta = picture?.getElementsByTagNameNS('*', 'docPr')[0];
      return image(archive!.links.get(id) || '', meta ? prop(meta, 'descr') : '');
    }
    if (tag === 'tbl' || tag === 'table') {
      const rows = Array.from(el.getElementsByTagNameNS('*', 'tr'));
      const table: string[][] = [];
      for (const tr of rows) {
        const cells: string[] = [];
        for (const c of tr.children)
          if (['tc', 'th', 'td'].includes(c.localName)) {
            cells.push((await render(c, depth + 1)).trim().replace(/\n+/g, ' ').replace(/\|/g, '\\|'));
          }
        if (cells.length) table.push(cells);
      }
      if (!table.length) return '';
      const columns = Math.max(...table.map((row) => row.length));
      if (columns * table.length > 4000) throw new ImportError('表格过大，请拆分文稿');
      if (!plain) table.splice(1, 0, Array(columns).fill('---'));
      return (
        '\n\n' +
        table
          .map((row) =>
            plain
              ? row.join('\t')
              : '| ' + Array.from({ length: columns }, (_, i) => row[i] || '').join(' | ') + ' |',
          )
          .join('\n') +
        '\n\n'
      );
    }
    const body = await children();
    if (!body.trim()) return body;
    if (tag === 'a' || tag === 'hyperlink')
      return link(word ? archive!.links.get(prop(el, 'id')) || '' : prop(el, 'href'), body);
    if (tag === 'p' || /^h[1-6]$/.test(tag) || tag === 'li') {
      const props = child(el, 'pPr');
      const style = child(props, 'pStyle');
      const name = style ? prop(style, 'val') : el.getAttribute('class') || '';
      const level = /^h\d$/.test(tag)
        ? Number(tag[1])
        : Number(/(?:heading|标题|^)([1-6])$/i.exec(name)?.[1]) ||
          (/^(?:title|标题|msotitle)$/i.test(name) ? 1 : 0);
      const list = tag === 'li' || child(props, 'numPr') || /MsoListParagraph/.test(name);
      const prefix = plain ? '' : level ? '#'.repeat(level) + ' ' : list ? '- ' : '';
      return prefix + body.trim() + (list ? '\n' : '\n\n');
    }
    if (tag === 'div' || tag === 'section' || tag === 'blockquote') return body.trim() + '\n\n';
    if (!plain) {
      const style = el.getAttribute?.('style') || '';
      const props = child(el, 'rPr');
      if (
        tag === 'strong' ||
        tag === 'b' ||
        enabled(child(props, 'b')) ||
        /font-weight:\s*(?:bold|[7-9]00)/.test(style)
      )
        return '**' + body + '**';
      if (tag === 'em' || tag === 'i' || enabled(child(props, 'i'))) return '*' + body + '*';
    }
    return body;
  }
  const text = (await render(root))
    .replace(/\n[ \t]+\n/g, '\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!text) throw new ImportError('未读到正文，请尝试导入 .docx 或粘贴文字');
  return { text, missing };
}

export function articleFields(markdown: string) {
  const lines = markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .split(/\n/)
    .map(markdownSummary)
    .filter(Boolean);
  return {
    title: (lines[0] || '').slice(0, 80),
    summary: (lines.slice(1).join(' ') || lines[0] || '').slice(0, 160),
  };
}
