import { AppShell } from "@/components/app/AppShell";

/** Every page under this group is client-rendered behind authentication. */
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
