import { Plus, Trash2 } from 'lucide-react';

export type EventLink = { label: string; url: string };

export function EventLinksEditor({ links, onChange }: { links: EventLink[]; onChange: (links: EventLink[]) => void }) {
  function updateLink(index: number, field: keyof EventLink, value: string) {
    onChange(links.map((link, position) => position === index ? { ...link, [field]: value } : link));
  }

  return <fieldset className="news-links">
    <legend>외부 링크</legend>
    {links.map((link, index) => <div className="news-link" key={index}>
      <label className="itda-label">버튼 이름 {index + 1}
        <input required maxLength={80} value={link.label} placeholder="외부 신청서 열기"
          onChange={event => updateLink(index, 'label', event.target.value)} />
      </label>
      <label className="itda-label">링크 주소 {index + 1}
        <input required type="url" maxLength={2000} value={link.url} placeholder="https://"
          onChange={event => updateLink(index, 'url', event.target.value)} />
      </label>
      <button type="button" className="icon-button" aria-label={`링크 ${index + 1} 삭제`}
        onClick={() => onChange(links.filter((_, position) => position !== index))}><Trash2 size={17} /></button>
    </div>)}
    <button type="button" className="secondary-button" disabled={links.length >= 10}
      onClick={() => onChange([...links, { label: '', url: '' }])}><Plus size={16} /> 링크 추가</button>
  </fieldset>;
}
