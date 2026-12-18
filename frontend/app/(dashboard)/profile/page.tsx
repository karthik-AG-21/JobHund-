import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getServerSessionUser } from "@/lib/serverAuth";
import Profile from "@/components/profile/ProfileSkillsEditor";
export default function ProfilePage() {
  return (
    <Suspense fallback={<p role="status">Loading profile...</p>}>
      <AuthenticatedProfile />
    </Suspense>
  );
}

async function AuthenticatedProfile() {
  const user = await getServerSessionUser();
  if (!user) redirect("/login?next=/profile");
  return <Profile user={user} />;
}
