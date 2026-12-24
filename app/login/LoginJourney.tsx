import { useTranslations } from "next-intl";
import "@fontsource/kaushan-script/latin-400.css";
import { CirclePlus, ChartColumn, CircleDot, Dumbbell, Feather, Flag, Footprints, Gift, Goal, HandFist, IdCard, MapPin, Medal, Target, TrendingUp, Trophy, UserRound, Users, Volleyball, Waves, type LucideIcon } from "lucide-react";
import { LOGIN_ART, smallPhoto, SPORT_TILES } from "@/lib/stock-photos";
import { OPEN_SPORTS, type LoginStat } from "@/lib/home-stats";

// The photo half of /login says what the app does for the person signing up: training first, a
// match when they are ready (owner, 23 Oct 2026; training first since 24 Dec 2026, ADR-017). On a
// wide screen, as in the owner's design: the owner's athletes picture beside the line, the
// real-count stats bar and the sport tiles. On a phone: five steps from training to the
// ranking, lit one after another. Every number is a real count (lib/home-stats loginStats);
// only football and futsal can be played on the site today, so they are marked open, the rest
// "soon", with a line that says so (AGENTS.md rules 7 and 8).
type Step = "train" | "progress" | "card" | "compete" | "rank";
type Sport = "football" | "futsal" | "basketball" | "volleyball" | "tennis" | "badminton" | "athletics" | "swimming" | "boxing";
type PhotoSport = keyof typeof SPORT_TILES;
const STEPS: [Step, LucideIcon][] = [["train", Dumbbell], ["progress", TrendingUp], ["card", IdCard], ["compete", Flag], ["rank", Trophy]];
// As in the owner's design: the first row shows each ball on its own surface (SPORT_TILES,
// licensed, no brand), the second row line icons. Futsal leads the second row: it is open.
const SPORTS: [Sport, LucideIcon][] = [
  ["football", Goal], ["basketball", CircleDot], ["volleyball", Volleyball], ["tennis", Target], ["badminton", Feather],
  ["futsal", Goal], ["athletics", Footprints], ["swimming", Waves], ["boxing", HandFist],
];
const isOpen = (sport: Sport) => (OPEN_SPORTS as readonly string[]).includes(sport);
const tilePhoto = (sport: Sport) => (sport in SPORT_TILES ? SPORT_TILES[sport as PhotoSport].src : null);
const STAT_ICONS: Record<LoginStat["key"], LucideIcon> = { athletes: Users, tournaments: Trophy, results: ChartColumn, sports: Medal, roles: UserRound, fee: Gift, provinces: MapPin };

export function LoginJourney({ stats }: { stats: LoginStat[] }) {
  const t = useTranslations("loginPage.journey");
  const ts = useTranslations("loginPage.sports");
  const tn = useTranslations("loginPage.stats");
  return (
    <div className="lg-story">
      {/* Shown from 900px; a phone picks the small file, which its background shows already. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="lg-art" src={LOGIN_ART.src} srcSet={`${smallPhoto(LOGIN_ART)} 950w, ${LOGIN_ART.src} 1400w`} sizes="(max-width: 640px) 1px, 1400px" alt="" width={1400} height={1120} decoding="async" />
      <p className="lg-tagline" lang="en">More Than a Game</p>
      <ol className="lg-journey" aria-label={t("label")}>
        {STEPS.map(([key, Icon], index) => (
          <li key={key} style={{ "--i": index } as React.CSSProperties}>
            <span className="lg-journey-icon" aria-hidden="true"><Icon size={20} /></span>
            <span className="lg-journey-text">{t(key)}</span>
          </li>
        ))}
      </ol>
      {stats.length > 0 && <dl className="lg-stats">
        {stats.map(({ key, value }) => {
          const Icon = STAT_ICONS[key];
          return <div key={key}><Icon size={26} aria-hidden="true" /><dt>{tn(key)}</dt><dd className="gl-num">{key === "fee" && value === 0 ? tn("free") : value.toLocaleString("en-US")}</dd></div>;
        })}
      </dl>}
      <ul className="lg-sports" aria-label={ts("label")}>
        {SPORTS.map(([key, Icon], index) => {
          const photo = tilePhoto(key);
          const open = isOpen(key);
          return <li key={key} className={[open ? "is-open" : "", photo ? "has-photo" : ""].filter(Boolean).join(" ") || undefined}
            style={{ "--i": index, ...(photo ? { "--tile": `url(${photo})` } : {}) } as React.CSSProperties}>
            {!photo && <Icon size={30} aria-hidden="true" />}<span>{ts(key)}</span><small>{open ? ts("open") : ts("soon")}</small>
          </li>;
        })}
        <li className="is-more" style={{ "--i": SPORTS.length } as React.CSSProperties}><CirclePlus size={30} aria-hidden="true" /><span>{ts("more")}</span></li>
      </ul>
      <p className="lg-sports-note">{ts("note")}</p>
    </div>
  );
}
