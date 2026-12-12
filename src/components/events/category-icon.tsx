import { Drama, Briefcase, Brush, Handshake, Martini, Music, Palette, PartyPopper, Smile, Sparkles, Tent, Trophy, Users, Utensils, type LucideIcon } from "lucide-react";

const map: Record<string, LucideIcon> = {
  music: Music, martini: Martini, utensils: Utensils, palette: Palette, brush: Brush, handshake: Handshake,
  party: PartyPopper, users: Users, trophy: Trophy, tent: Tent, smile: Smile, briefcase: Briefcase, drama: Drama, sparkles: Sparkles,
};
export function CategoryIcon({ icon, className }: { icon: string; className?: string }) {
  const Icon = map[icon] ?? Sparkles;
  return <Icon className={className} strokeWidth={1.8} />;
}
