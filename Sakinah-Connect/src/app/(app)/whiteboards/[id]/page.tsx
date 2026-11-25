"use client";
import { use } from "react";
import { WorkspaceWhiteboardEditor } from "@/components/workspace-whiteboard-editor";

export default function WorkspaceWhiteboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <WorkspaceWhiteboardEditor boardId={id} />;
}
