import Link from 'next/link'
import { Bell } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { unreadBadge } from '@/lib/notification-unread'

// A single inline entry point to /notifications for the venue pages, which have their
// own headers rather than SiteNav.
export default function NotificationBellLink({ unreadCount }: { unreadCount: number | null | undefined }) {
  const t = useTranslations('notifications')
  const badge = unreadBadge(unreadCount)

  return <Link
    href="/notifications"
    aria-label={badge ? t('bellLabelUnread', { count: badge.count }) : t('bellLabel')}
    style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 44, color: '#fff', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}
  >
    <Bell size={16} aria-hidden="true" />
    <span>{t('bell')}</span>
    {badge && <span aria-hidden="true" style={{ minWidth: 18, boxSizing: 'border-box', borderRadius: 9, padding: '0 5px', background: '#16E06E', color: '#0B1220', fontSize: 12, fontWeight: 700, lineHeight: '18px', textAlign: 'center' }}>{badge.text}</span>}
  </Link>
}
