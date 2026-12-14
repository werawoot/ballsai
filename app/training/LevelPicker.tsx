import { useTranslations } from 'next-intl'

export default function LevelPicker({ level, select }: { level: number; select: (level: number) => void }) {
  const t = useTranslations('challenge')
  return <fieldset className="level-picker">
    <legend>{t('level')}</legend>
    {(['easy','mid','full'] as const).map((key,i) =>
      <button key={key} type="button" aria-pressed={level === i} onClick={() => select(i)}>{t(key)}</button>)}
    <small>{t('hint')}</small>
  </fieldset>
}
