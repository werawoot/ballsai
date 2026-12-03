import BrandMark from "@/components/BrandMark";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Database, MapPin, Building2, Users } from "lucide-react";
import Link from "next/link";
import {
  getAllRegions,
  getAllProvinces,
  getProvincesWithRegion,
} from "@/lib/db/thailand-queries";

const LIST_SIZE = 50;

export default async function InfrastructurePage() {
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

  // Fetch all infrastructure data with direct queries
  const [
    regions,
    provinces,
    provincesWithRegion,
    venuesData,
    allProfiles,
  ] = await Promise.all([
    getAllRegions(),
    getAllProvinces(),
    getProvincesWithRegion(),
    // Venues live in venue_profiles (sql/23). The old `venues` and `sports` tables are not used
    // by any other page, so they are not counted here.
    supabase
      .from("venue_profiles")
      .select("id, name, province, address, is_published", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(0, LIST_SIZE - 1),
    // Every profile is counted; only the newest LIST_SIZE are listed, and the page says so.
    supabase
      .from("profiles")
      .select("id, full_name, role, team", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(0, LIST_SIZE - 1),
  ]);
  const venueCount = venuesData.count ?? venuesData.data?.length ?? 0;
  const profileCount = allProfiles.count ?? allProfiles.data?.length ?? 0;

  const stats = [
    { icon: <MapPin aria-hidden size={18} />, label: "Provinces", value: provinces.length, tone: "ag-is-green" },
    { icon: <Building2 aria-hidden size={18} />, label: "Regions", value: regions.length, tone: "ag-is-navy" },
    { icon: <Database aria-hidden size={18} />, label: "Venues", value: venueCount, tone: "ag-is-amber" },
    { icon: <Users aria-hidden size={18} />, label: "Profiles", value: profileCount, tone: "ag-is-navy" },
  ];

  return (
    <main className="ag-page">
      <header className="ag-topbar">
        <Link href="/admin" className="ag-brand"><BrandMark size={22} /> DOENSAI.com</Link>
        <span>INFRASTRUCTURE</span>
      </header>

      <section className="ag-hero">
        <div>
          <h1>INFRASTRUCTURE<br /><em>MANAGEMENT</em></h1>
          <p>จัดการข้อมูลพื้นฐานของระบบ</p>
        </div>
      </section>

      <div className="ag-metrics is-four">
        {stats.map((stat) => (
          <article key={stat.label} className={`ag-metric ${stat.tone}`}>
            <span className="ag-icon">{stat.icon}</span>
            <b className="ag-value">{stat.value}</b> <strong>{stat.label}</strong>
          </article>
        ))}
      </div>

      <h2 className="ag-section-title ag-caps">ภูมิภาค (Regions)</h2>
      <div className="ag-table is-3" role="table" aria-label="ภูมิภาค (Regions)">
        <div role="row" className="ag-thead"><span role="columnheader">ID</span><span role="columnheader">English</span><span role="columnheader">ไทย</span></div>
        {regions.map((region) => (
          <div role="row" key={region.region_id}>
            <span role="cell" className="ag-id">{region.region_id}</span>
            <span role="cell" className="ag-strong">{region.region_name_en}</span>
            <span role="cell" className="ag-soft">{region.region_name_th}</span>
          </div>
        ))}
      </div>

      <h2 className="ag-section-title ag-caps">จังหวัด (Provinces)</h2>
      <div className="ag-table is-4" role="table" aria-label="จังหวัด (Provinces)">
        <div role="row" className="ag-thead"><span role="columnheader">ID</span><span role="columnheader">English</span><span role="columnheader">ไทย</span><span role="columnheader">Region</span></div>
        {provincesWithRegion.map((province) => (
          <div role="row" key={province.province_id}>
            <span role="cell" className="ag-id">{province.province_id}</span>
            <span role="cell" className="ag-strong">{province.province_name_en}</span>
            <span role="cell" className="ag-soft">{province.province_name_th}</span>
            <span role="cell" className="ag-region">{province.region_name_en}</span>
          </div>
        ))}
      </div>

      <h2 className="ag-section-title ag-caps">สนามกีฬา (Venues)</h2>
      <div className="ag-table is-venue" role="table" aria-label="สนามกีฬา (Venues)">
        <div role="row" className="ag-thead"><span role="columnheader">ID</span><span role="columnheader">Name</span><span role="columnheader">Location</span><span role="columnheader">Status</span></div>
        {(venuesData.data || []).map((venue) => (
          <div role="row" key={venue.id}>
            <span role="cell" className="ag-id">{venue.id.slice(0, 6)}</span>
            <span role="cell" className="ag-strong">{venue.name}</span>
            <span role="cell" className="ag-soft">{venue.address}<br /><span className="ag-meta-text">{venue.province}</span></span>
            <span role="cell"><span className={`ag-chip ${venue.is_published ? "ag-is-green" : ""}`}>{venue.is_published ? "Live" : "Hidden"}</span></span>
          </div>
        ))}
        {venueCount > LIST_SIZE && <div role="row" className="ag-more-rows"><span role="cell">...and {venueCount - LIST_SIZE} more venues</span></div>}
      </div>

      <h2 className="ag-section-title ag-caps">ผู้ใช้งาน (Profiles)</h2>
      <div className="ag-table is-profile" role="table" aria-label="ผู้ใช้งาน (Profiles)">
        <div role="row" className="ag-thead"><span role="columnheader">ID</span><span role="columnheader">Name</span><span role="columnheader">Role</span><span role="columnheader">Team</span></div>
        {allProfiles.data?.map((profile) => (
          <div role="row" key={profile.id}>
            <span role="cell" className="ag-id">{profile.id.slice(0, 6)}...</span>
            <span role="cell" className="ag-strong">{profile.full_name || "-"}</span>
            <span role="cell"><span className={`ag-chip ${profile.role === "admin" ? "ag-is-navy" : profile.role === "organizer" ? "ag-is-amber" : ""}`}>{profile.role || "user"}</span></span>
            <span role="cell" className="ag-soft">{profile.team || "-"}</span>
          </div>
        ))}
        {profileCount > LIST_SIZE && <div role="row" className="ag-more-rows"><span role="cell">...and {profileCount - LIST_SIZE} more profiles</span></div>}
      </div>
    </main>
  );
}
