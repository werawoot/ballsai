import type { ReactNode } from 'react'

// One field of a form on a glass working page: its label above, an icon inside, and for a long
// answer (`rows`) a box of several lines. The label holds the field, so a tap on it lands there.
export default function GlassField({ icon, label, value, onChange, placeholder = '', type = 'text', required = false, rows }: {
  icon: ReactNode
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  type?: string
  required?: boolean
  rows?: number
}) {
  const field = { className: 'gp-input', value, placeholder, onChange: (event: { target: { value: string } }) => onChange(event.target.value) }
  return <label className="gp-field">
    <span>{label} {required && <i>*</i>}</span>
    <span className="gp-icon-input">{icon}{rows ? <textarea {...field} rows={rows} /> : <input {...field} type={type} />}</span>
  </label>
}
