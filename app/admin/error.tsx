'use client'

// Shared by every admin page; on the glass design with the shell (admin-glass.css, .admin-state).
export default function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="admin-state"><section className="admin-state-card"><p className="admin-state-eyebrow">ADMIN CONTROL PLANE</p><h1>หน้านี้เปิดไม่สำเร็จ</h1><p>ข้อมูลของนักกีฬาไม่ได้ถูกเปลี่ยนแปลง กรุณาลองเปิดอีกครั้ง หากปัญหายังอยู่ให้ตรวจที่ System Health</p><button type="button" onClick={() => reset()}>ลองใหม่</button></section></main>
}
