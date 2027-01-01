import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import OnboardingFlow from "./OnboardingFlow";
import { fetchMyAppMode } from "@/lib/app-mode-data";
import { waitsToOrganize } from "@/lib/organizer-access";
import { homeKind } from "@/lib/role-home";
import { LANDING_PATH, safeNextPath } from "@/lib/safe-next";
import { landingFor, mayBecomeAthlete, welcomeIsDone } from "@/lib/onboarding";
import { startsTraining } from "@/lib/training/start-path";

export default async function WelcomePage(props: { searchParams: Promise<{ next?: string; again?: string }> }) {
  const searchParams = await props.searchParams;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  const nextPath = safeNextPath(searchParams.next);
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);

  const again = searchParams.again === "1";
  // No page asked for the sign-in: the role decides. Without a role, or when it cannot be read, "ของฉัน" does.
  const landing = nextPath === LANDING_PATH;
  const asked = landing ? "/profile" : nextPath;
  const [role, mode] = await Promise.all([
    supabase.from("profiles").select("onboarding_completed_at, onboarding_persona, role").eq("id", user.id).maybeSingle(),
    landing && !again ? fetchMyAppMode(supabase, user.id) : null,
  ]);

  // The phone's icon opens here: a failed read never asks the role again over the answers already saved.
  if (role.error && !again) {
    console.error(JSON.stringify({ level: "error", event: "welcome_role_failed", code: role.error.code ?? null }));
    redirect(asked);
  }
  if (welcomeIsDone(role.data?.onboarding_completed_at, searchParams.again)) {
    if (!landing) redirect(nextPath);
    const who = { persona: role.data?.onboarding_persona, role: role.data?.role };
    // "ผู้จัด" is saved as a coach until an admin approves it, so only a coach may be waiting.
    const waiting = homeKind(who) === "coach" && await waitsToOrganize(supabase, user.id);
    redirect(landingFor({ ...who, mode, waiting }));
  }
  if (!again && mayBecomeAthlete(role) && startsTraining(nextPath)) redirect(nextPath);

  return <OnboardingFlow email={user.email ?? ""} nextPath={asked} userId={user.id} />;
}
