import { buildFilesZip } from '@tokenlift/extractor/browser';
import fs from 'node:fs/promises';
import path from 'node:path';

const PLUGIN_FILES = ['manifest.json', 'code.js', 'ui.html', 'README.txt'];

export async function GET() {
  const pluginDir = path.join(process.cwd(), 'public', 'figma-plugin');
  const entries = await Promise.all(
    PLUGIN_FILES.map(async (name) => ({
      name,
      content: await fs.readFile(path.join(pluginDir, name), 'utf8'),
    }))
  );

  const zipBuffer = await buildFilesZip(entries);
  return new Response(new Uint8Array(zipBuffer), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="tokenlift-figma-plugin.zip"',
    },
  });
}
