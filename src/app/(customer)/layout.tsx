import { BottomNav } from "@/components/site/bottom-nav";
import { TopNav } from "@/components/site/top-nav";
import { SiteFooter } from "@/components/site/footer";

export default function CustomerLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <TopNav />
      <main className="pb-nav md:pb-0">{children}</main>
      <SiteFooter />
      <BottomNav />
    </>
  );
}
