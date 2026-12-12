import Image from "next/image";
import { BrandMark } from "./logo";

/** Brand splash for phones: logo, tagline and a concert crowd. Pure CSS fade; hidden once seen this session. */
export function Splash() {
  return (
    <div aria-hidden className="splash pointer-events-none fixed inset-0 z-[100] flex flex-col bg-ink md:hidden">
      <div className="flex flex-1 flex-col items-center justify-center pt-[18vh] pb-8">
        <BrandMark size="lg" tagline className="items-center [&_img]:!h-[52px] [&>span]:text-[19px]" />
      </div>
      <div className="relative h-[46vh]">
        <Image src="https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=900&q=70" alt="" fill sizes="100vw" priority className="object-cover" />
        <div className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-ink to-transparent" />
      </div>
    </div>
  );
}
