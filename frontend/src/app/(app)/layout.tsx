import { WorkspaceProvider } from "@/lib/workspace-context";

export default function AppRouteGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>;
}
