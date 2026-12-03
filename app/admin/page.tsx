import BrandMark from "@/components/BrandMark";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Activity, Database, Plus, ShieldAlert, Trophy, UserCheck, UserX } from "lucide-react";
import Link from "next/link";
import DeletePlayerButton from "./DeletePlayerButton";
import EditPlayerButton from "./EditPlayerButton";
import { ACTIVE_SEASON, ACTIVE_SPORT } from "@/lib/season";
import { skillText } from "@/lib/skill-ratings";

const RANKING_PAGE_SIZE = 25

function pageNumber(value: string | undefined) {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : 1
}

export default async function AdminPage(props: { searchParams?: Promise<{ page?: string; q?: string }> }) {
  const searchParams = await props.searchParams;
  const page = pageNumber(searchParams?.page)
  const query = searchParams?.q?.trim().slice(0, 80) ?? ''
  const offset = (page - 1) * RANKING_PAGE_SIZE
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "admin") redirect("/");

  let rankingQuery = supabase
      .from("player_ranks")
      .select("*", { count: 'exact' })
      .eq("sport", ACTIVE_SPORT)
      .eq("season", ACTIVE_SEASON)
  if (query) rankingQuery = rankingQuery.ilike('player_name', `%${query.replace(/[,%_]/g, '')}%`)

  const { data: players, count: playerCount } = await rankingQuery
    .order("pts", { ascending: false })
    .range(offset, offset + RANKING_PAGE_SIZE - 1)
  const totalPlayers = playerCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalPlayers / RANKING_PAGE_SIZE))
  const pageHref = (target: number) => {
    const params = new URLSearchParams({ page: String(target) })
    if (query) params.set('q', query)
    return `/admin?${params.toString()}`
  }

  return (
    <main className="ag-page">
      <header className="ag-topbar">
        <Link href="/" className="ag-brand"><BrandMark size={22} /> DOENSAI.com</Link>
        <span>ADMIN</span>
      </header>

      <section className="ag-hero">
        <div>
          <h1>ADMIN<br /><em>PANEL</em></h1>
          <p>จัดการ Power Rating Season {ACTIVE_SEASON}</p>
        </div>
      </section>

      <div className="ag-toolbar">
        <h2 className="ag-caps">{query ? `ผลค้นหา “${query}”` : 'นักกีฬาที่มี Ranking'} ({totalPlayers.toLocaleString()})</h2>
        <div className="ag-links">
          <Link href="/admin/hall" className="ag-btn"><Trophy aria-hidden size={14} /> Hall of Fame</Link>
          <Link href="/admin/moderation" className="ag-btn"><ShieldAlert aria-hidden size={14} /> Moderation</Link>
          <Link href="/admin/operations" className="ag-btn is-dark"><Activity aria-hidden size={14} /> Operations</Link>
          <Link href="/admin/trust" className="ag-btn"><ShieldAlert aria-hidden size={14} /> Trust Desk</Link>
          <Link href="/admin/infrastructure" className="ag-btn"><Database aria-hidden size={14} /> Infrastructure</Link>
          <Link href="/admin/create" className="ag-btn is-primary"><Plus aria-hidden size={14} /> เพิ่มนักกีฬา</Link>
        </div>
      </div>

      <form action="/admin" method="GET" className="ag-searchbar">
        <input name="q" defaultValue={query} placeholder="ค้นหาชื่อนักกีฬาใน Ranking" aria-label="ค้นหาชื่อนักกีฬาใน Ranking" />
        <button type="submit" className="ag-btn is-dark">ค้นหา</button>
        {query && <Link href="/admin">ล้าง</Link>}
      </form>

      <div className="ag-players">
        {players?.map((p, i) => (
          <article key={p.id} className="ag-item">
            <div className="ag-player-head">
              <span className="ag-rank">{offset + i + 1}</span>
              <div className="ag-item-body">
                <b>{p.player_name}</b>
                <div className={`ag-linked ${p.player_id ? 'ag-is-green' : 'ag-is-amber'}`}>
                  {p.player_id ? <UserCheck aria-hidden size={13} /> : <UserX aria-hidden size={13} />}
                  {p.player_id ? "เชื่อม Athlete Account แล้ว" : "ยังไม่เชื่อมบัญชี"}
                </div>
                <div className="ag-chips">
                  <span className="ag-pos">{p.position}</span>
                  <span className="ag-meta-text">{p.team}</span>
                  <span className="ag-meta-text">{p.province}</span>
                </div>
              </div>
              <div className="ag-ovr">
                <b>{p.ovr}</b>
                <small>{p.pts.toLocaleString()} Power</small>
              </div>
            </div>

            <div className="ag-stats">
              {[
                ["PAC", p.pac],
                ["SHO", p.sho],
                ["PAS", p.pas],
                ["DRI", p.dri],
                ["DEF", p.def],
              ].map(([key, val]) => (
                <div key={key}>
                  <b>{skillText(val)}</b>
                  <span>{key}</span>
                </div>
              ))}
            </div>

            <div className="ag-row-actions">
              <EditPlayerButton player={p} />
              <DeletePlayerButton playerId={p.id} />
            </div>
          </article>
        ))}
        {!players?.length && <div className="ag-empty-box">ไม่พบนักกีฬาในเงื่อนไขนี้</div>}
      </div>
      {totalPages > 1 && <nav aria-label="หน้ารายการ Ranking" className="ag-pager">
        {page > 1 ? <Link href={pageHref(page - 1)} className="ag-btn">ก่อนหน้า</Link> : <span className="ag-btn is-off">ก่อนหน้า</span>}
        <span>หน้า {page.toLocaleString()} / {totalPages.toLocaleString()}</span>
        {page < totalPages ? <Link href={pageHref(page + 1)} className="ag-btn is-dark">ถัดไป</Link> : <span className="ag-btn is-off">ถัดไป</span>}
      </nav>}
    </main>
  );
}
