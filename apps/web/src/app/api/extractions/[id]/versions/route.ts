import { NextResponse } from 'next/server';
import { getLocalExtraction, saveLocalExtraction } from '@/lib/extractions-store';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { canAccessLocalExtraction, getActiveWorkspaceId } from '@/lib/workspace';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const currentUserId = await getActiveWorkspaceId();

  const local = getLocalExtraction(id);
  if (local) {
    if (!canAccessLocalExtraction(local, currentUserId, 'read')) {
      return NextResponse.json({ error: 'Extraction not found.' }, { status: 404 });
    }
    const versions = local.versions && local.versions.length > 0
      ? local.versions
      : [
          {
            id: `v-init-${id}`,
            version_number: 'v1.0.0',
            change_summary: 'Canonical multi-page baseline extraction',
            created_at: local.created_at,
          },
        ];
    return NextResponse.json({ versions });
  }

  if (id.startsWith('ext_demo_') || id.startsWith('preset-')) {
    return NextResponse.json({
      versions: [
        {
          id: 'v-demo-1',
          version_number: 'v1.0.0',
          change_summary: 'Canonical multi-page baseline extraction',
          created_at: new Date().toISOString(),
        },
      ],
    });
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({
      versions: [
        {
          id: 'v-demo-1',
          version_number: 'v1.0.0',
          change_summary: 'Canonical multi-page baseline extraction',
          created_at: new Date().toISOString(),
        },
      ],
    });
  }

  const { data, error } = await supabase
    .from('extraction_versions')
    .select('id, version_number, change_summary, created_at')
    .eq('extraction_id', id)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ versions: [] }, { status: 200 });
  }

  return NextResponse.json({ versions: data ?? [] });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const currentUserId = await getActiveWorkspaceId();

  let body: { changeSummary?: string; versionNumber?: string } = {};
  try {
    body = await req.json();
  } catch {
    // empty body
  }

  const versionNumber = String(body.versionNumber || `v${Date.now().toString().slice(-4)}`).slice(0, 32);
  const changeSummary = String(body.changeSummary || 'Design spec version snapshot').slice(0, 240);

  // 1. Local extraction version snapshot (strictly require workspace ownership)
  const local = getLocalExtraction(id);
  if (local) {
    if (!canAccessLocalExtraction(local, currentUserId, 'write')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
    const existing = local.versions && local.versions.length > 0
      ? local.versions
      : [
          {
            id: `v-init-${id}`,
            version_number: 'v1.0.0',
            change_summary: 'Canonical multi-page baseline extraction',
            created_at: local.created_at,
          },
        ];
    const newVer = {
      id: `v-local-${Date.now()}`,
      version_number: versionNumber,
      change_summary: changeSummary,
      created_at: new Date().toISOString(),
    };
    saveLocalExtraction({
      ...local,
      versions: [newVer, ...existing],
    });
    return NextResponse.json(newVer, { status: 201 });
  }

  // 2. Demo preset
  if (id.startsWith('ext_demo_') || id.startsWith('preset-')) {
    return NextResponse.json(
      {
        id: `v-demo-${Date.now()}`,
        version_number: versionNumber,
        change_summary: changeSummary,
        created_at: new Date().toISOString(),
      },
      { status: 201 }
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      {
        id: `v-demo-${Date.now()}`,
        version_number: versionNumber,
        change_summary: changeSummary,
        created_at: new Date().toISOString(),
      },
      { status: 201 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: extraction, error: extError } = await supabase
    .from('extractions')
    .select('id, tokens, markdown')
    .eq('id', id)
    .eq('user_id', user.id)
    .single();

  if (extError || !extraction) {
    return NextResponse.json({ error: 'Extraction not found.' }, { status: 404 });
  }

  const { data: newVersion, error: insertError } = await supabase
    .from('extraction_versions')
    .insert({
      extraction_id: id,
      version_number: versionNumber,
      tokens: extraction.tokens,
      markdown: extraction.markdown,
      change_summary: changeSummary,
    })
    .select('id, version_number, change_summary, created_at')
    .single();

  if (insertError) {
    return NextResponse.json({ error: 'Failed to create version snapshot.' }, { status: 500 });
  }

  return NextResponse.json(newVersion, { status: 201 });
}
