import { generateDeveloperExports, type TokensPayload } from '@tokenlift/extractor/browser';
import { NextResponse } from 'next/server';
import { getLocalExtraction } from '@/lib/extractions-store';
import { SHOWCASE_PRESETS } from '@/lib/showcase';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const ALLOWED_FORMATS = new Set([
  'design.md',
  'tokens.dtcg.json',
  'skill.md',
  'theme.css',
  'tokens.css',
  'evidence.json',
]);

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const format = (searchParams.get('format') || 'design.md').toLowerCase();

  if (!ALLOWED_FORMATS.has(format)) {
    return NextResponse.json({ error: 'Unsupported export format.' }, { status: 400 });
  }

  let tokens: TokensPayload | null = null;
  let markdown: string | null = null;

  const local = getLocalExtraction(id);
  if (local && local.is_public && local.status === 'done' && local.tokens) {
    tokens = local.tokens;
    markdown = local.markdown;
  } else if (id.startsWith('ext_demo_') || id.startsWith('preset-')) {
    const presetKey = id.includes('stripe') ? 'stripe' : id.includes('apple') ? 'apple' : 'linear';
    const preset = SHOWCASE_PRESETS.find((p) => p.id === presetKey) ?? SHOWCASE_PRESETS[0];
    tokens = preset.tokens;
    markdown = preset.markdown;
  } else {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { data } = await supabase
        .from('extractions')
        .select('tokens, markdown')
        .eq('id', id)
        .eq('is_public', true)
        .eq('status', 'done')
        .single();
      if (data?.tokens) {
        tokens = data.tokens as TokensPayload;
        markdown = (data.markdown as string) ?? null;
      }
    }
  }

  if (!tokens) {
    return NextResponse.json({ error: 'Public extraction not found.' }, { status: 404 });
  }

  const exportsBundle = generateDeveloperExports(tokens);
  const bodyMap: Record<string, { content: string; contentType: string }> = {
    'design.md': { content: markdown ?? exportsBundle.officialDesignMd, contentType: 'text/markdown; charset=utf-8' },
    'tokens.dtcg.json': { content: exportsBundle.dtcgTokensJson, contentType: 'application/json; charset=utf-8' },
    'skill.md': { content: exportsBundle.agentSkillMarkdown, contentType: 'text/markdown; charset=utf-8' },
    'theme.css': { content: exportsBundle.tailwindV4Theme, contentType: 'text/css; charset=utf-8' },
    'tokens.css': { content: exportsBundle.cssVariables, contentType: 'text/css; charset=utf-8' },
    'evidence.json': { content: exportsBundle.evidenceJson, contentType: 'application/json; charset=utf-8' },
  };

  const selected = bodyMap[format];
  return new Response(selected.content, {
    headers: {
      'Content-Type': selected.contentType,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
