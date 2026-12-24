import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import OnboardingFlow from "./OnboardingFlow";
import { safeNextPath } from "@/lib/safe-next";
import { becomesAthlete, welcomeIsDone } from "@/lib/onboarding";
import { startsTraining } from "@/lib/training/start-path";

export default async function WelcomePage(props: { searchParams: Promise<{ next?: string; again?: string }> }) {
  const searchParams = await props.searchParams;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(safeNextPath(searchParams.next))}`);

  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarding_completed_at, onboarding_persona")
    .eq("id", user.id)
    .maybeSingle();

  const nextPath = safeNextPath(searchParams.next);
  if (welcomeIsDone(profile?.onboarding_completed_at, searchParams.again)) redirect(nextPath);
  if (searchParams.again !== "1" && becomesAthlete(profile?.onboarding_persona) && startsTraining(nextPath)) redirect(nextPath);

  return <OnboardingFlow email={user.email ?? ""} nextPath={nextPath} userId={user.id} />;
}
