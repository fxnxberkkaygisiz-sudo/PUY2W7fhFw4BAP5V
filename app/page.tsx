import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Mailbox from "@/components/mailbox/Mailbox";
import type { MailAddress, Profile } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Page() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profileRow } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  const profile: Profile =
    profileRow ?? {
      id: user.id,
      name: user.email?.split("@")[0] ?? "Kullanıcı",
      perms: ["support.view", "support.reply", "comms.email"],
      signature: "",
      is_active: true,
      created_at: new Date().toISOString(),
    };

  const { data: addresses } = await supabase
    .from("mail_addresses")
    .select("*")
    .eq("active", true)
    .order("created_at", { ascending: true });

  return (
    <Mailbox
      profile={profile}
      addresses={(addresses as MailAddress[]) ?? []}
      sendingDomain={process.env.MAILGUN_SENDING_DOMAIN || ""}
      appName={process.env.NEXT_PUBLIC_APP_NAME || "Mailbox"}
    />
  );
}
