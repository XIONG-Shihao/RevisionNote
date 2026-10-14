import { useId } from 'react';
import { t } from '../i18n';

// Keep the date format and time labels tied to the app language, not the OS locale.
export function CompletionInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  const [date, time = '00:00'] = value.split('T');
  const [hour, minute] = time.split(':').map(Number);
  const updateTime = (nextHour: number, nextMinute: number) => {
    onChange(`${date}T${String(nextHour).padStart(2, '0')}:${String(nextMinute).padStart(2, '0')}`);
  };
  return <div className="completion-input">
    <label htmlFor={id}>{t('First completed')}</label>
    <input id={id} aria-label={t('First completed')} value={date} placeholder={'YYYY-MM-DD'} pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}" maxLength={10} required onChange={event => onChange(`${event.target.value}T${time}`)} />
    <div className="completion-time">
      <select aria-label={t('Completion hour')} value={hour} onChange={event => updateTime(Number(event.target.value), minute)}>{Array.from({ length: 24 }, (_, index) => <option key={index} value={index}>{String(index).padStart(2, '0')}</option>)}</select>
      <span aria-hidden="true">:</span>
      <select aria-label={t('Completion minute')} value={minute} onChange={event => updateTime(hour, Number(event.target.value))}>{Array.from({ length: 60 }, (_, index) => <option key={index} value={index}>{String(index).padStart(2, '0')}</option>)}</select>
    </div>
    <small>{t('This date is fixed after creation. Editing the note will not reset it.')}</small>
  </div>;
}
