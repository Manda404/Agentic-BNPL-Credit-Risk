import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, backend } from "@/lib/backend";
import styles from "./workspace.module.css";

/** The signed-in analyst, read on the server: streams into the rail, no "Connexion…" flash. */
export default async function Account() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) redirect("/login");
  const response = await backend("/api/me", {}, token);
  if (response.status === 401) redirect("/login");
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    return <p className={styles.accountDown}>Service des agents injoignable</p>;
  }
  const user = String(body.user);
  return (
    <p className={styles.account} title={user}>
      <span className={styles.initial} aria-hidden>
        {user.charAt(0).toUpperCase()}
      </span>
      <span className={styles.accountText}>
        <span className={styles.accountName}>{user}</span>
        <span className={styles.accountNote}>Questions journalisées à votre nom</span>
      </span>
    </p>
  );
}

export function AccountPlaceholder() {
  return (
    <p className={styles.account} aria-hidden>
      <span className={styles.initial} />
      <span className={styles.accountText}>
        <span className={styles.skeletonLine} style={{ width: 96 }} />
      </span>
    </p>
  );
}
