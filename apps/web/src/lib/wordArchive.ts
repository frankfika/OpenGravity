// A DOCX is an OPC package. Read just the main story, relationships and referenced
// pictures. Bound actual decompressed bytes, not just sizes advertised in the ZIP.
export async function wordArchive(file: File) {
  const data = await file.arrayBuffer();
  const view = new DataView(data);
  const u16 = (i: number) => view.getUint16(i, true);
  const u32 = (i: number) => view.getUint32(i, true);
  const decoder = new TextDecoder();
  const invalid = new Error('无法读取 Word 文档，请另存为未加密的 .docx 再试');
  let end = data.byteLength - 22;
  while (end >= 0 && u32(end) !== 0x06054b50) end--;
  if (end < 0 || u16(end + 10) > 4096) throw invalid;
  const entries = new Map<string, number>();
  let pos = u32(end + 16);
  for (let i = 0; i < u16(end + 10); i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50 || u16(pos + 8) & 1) throw invalid;
    const name = decoder.decode(data.slice(pos + 46, pos + 46 + u16(pos + 28)));
    entries.set(name, pos);
    pos += 46 + u16(pos + 28) + u16(pos + 30) + u16(pos + 32);
  }
  let remaining = 40 * 1024 * 1024;
  async function read(name: string) {
    const p = entries.get(name);
    if (p === undefined) throw invalid;
    const method = u16(p + 10),
      local = u32(p + 42),
      size = u32(p + 24);
    if (![0, 8].includes(method) || u32(local) !== 0x04034b50) throw invalid;
    if (size > 8 * 1024 * 1024 || size > remaining) throw new Error('文档展开后过大，请先压缩图片或拆分文档');
    const start = local + 30 + u16(local + 26) + u16(local + 28);
    const stream = file.slice(start, start + u32(p + 20)).stream();
    const reader = (
      method === 8 ? stream.pipeThrough(new DecompressionStream('deflate-raw')) : stream
    ).getReader();
    const output = new Uint8Array(size);
    let offset = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        if (offset + chunk.value.byteLength > size) throw invalid;
        output.set(chunk.value, offset);
        offset += chunk.value.byteLength;
      }
    } finally {
      await reader.cancel();
    }
    if (offset !== size) throw invalid;
    remaining -= size;
    return output;
  }
  async function xml(name: string) {
    const text = decoder.decode(await read(name));
    if (/<!DOCTYPE/i.test(text)) throw invalid;
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw invalid;
    return doc;
  }
  const links = new Map<string, string>();
  const refs = 'word/_rels/document.xml.rels';
  if (entries.has(refs)) {
    const rels = await xml(refs);
    for (const r of rels.documentElement.children) {
      const target = r.getAttribute('Target') || '';
      if (r.getAttribute('TargetMode') === 'External' && !/^https:\/\//i.test(target)) continue;
      links.set(r.getAttribute('Id') || '', target);
    }
  }
  return { document: await xml('word/document.xml'), links, read };
}
