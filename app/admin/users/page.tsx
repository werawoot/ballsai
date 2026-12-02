import { getTranslations } from 'next-intl/server'
import AccountSearch from './AccountSearch'
import '../organizers/organizers.css'

// Accounts and roles (owner, 2 Dec 2026; sql/113-115). An admin finds an account by its full email
// or the start of a name (3 characters or more); admin_find_accounts masks every email and writes
// the accounts returned to the audit log. The query goes by POST, never in the URL. Nothing here sets
// a role: the organizer role comes only from the person's own request (owner: "ต้องให้เขากดขอก่อน"),
// decided at /admin/organizers; an organizer can be revoked here with a reason (sql/89).
export default async function AdminUsersPage() {
  const t = await getTranslations('adminUsers')
  return (
    <main className="ao-page">
      <header className="ao-head">
        <p className="ao-eyebrow">{t('eyebrow')}</p>
        <h1>{t('title')}</h1>
        <p>{t('intro')}</p>
      </header>
      <AccountSearch />
    </main>
  )
}
