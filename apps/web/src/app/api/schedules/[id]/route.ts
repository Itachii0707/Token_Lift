import { NextResponse } from 'next/server';
import { deleteScheduleAsync } from '@/lib/automation-store';
import { getActiveWorkspaceId } from '@/lib/workspace';

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getActiveWorkspaceId();
  if (!userId) {
    return NextResponse.json({ error: 'Workspace session required.' }, { status: 401 });
  }
  const { id } = await context.params;
  if (!(await deleteScheduleAsync(userId, id))) {
    return NextResponse.json({ error: 'Schedule not found.' }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, id });
}
