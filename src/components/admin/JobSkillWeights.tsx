import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { validateSkillWeights, type SkillWeights } from '@/utils/skill-weights';

export function JobSkillWeights({ value, onChange }: { value: SkillWeights; onChange: (value: SkillWeights) => void }) {
  const [rangeError, setRangeError] = useState<number | null>(null);
  const total = value.reduce((sum, row) => sum + (Number.isFinite(row.weight) ? row.weight : 0), 0);
  const error = validateSkillWeights(value);
  return <section className="space-y-4 border-t border-[var(--border)] pt-5">
    <h3 className="font-semibold">Interview skill weightage</h3>
    <p className="text-sm text-[var(--textSecondary)]">Add skills once. These weights apply to all interview rounds (L2, L3 and L4), AI interview prompts and result evaluation. Use the same skill names as the Skills field. Leave empty to use defaults.</p>
    <div className="space-y-3 rounded-lg border border-[var(--border)] p-4">
      {value.map((row, index) => <div key={index} className="grid gap-2 sm:grid-cols-[1fr_8rem_auto]">
        <Input label="Skill" placeholder="e.g. Java" value={row.categoryName}
          onChange={event => onChange(value.map((item, i) => i === index ? { ...item, categoryName: event.target.value } : item))} />
        <Input label="Weight (%)" type="number" min={0} max={100} step="any" value={Number.isNaN(row.weight) ? '' : row.weight}
          error={rangeError === index ? 'Enter 0 to 100 only.' : undefined}
          onKeyDown={event => { if (['-', '+', 'e', 'E'].includes(event.key)) event.preventDefault(); }}
          onChange={event => {
            const weight = event.target.valueAsNumber;
            if (event.target.value !== '' && (!Number.isFinite(weight) || weight < 0 || weight > 100)) {
              setRangeError(index);
              return;
            }
            setRangeError(null);
            onChange(value.map((item, i) => i === index ? { ...item, weight } : item));
          }} />
        <Button type="button" variant="ghost" aria-label={`Remove ${row.categoryName || 'skill'}`}
          onClick={() => { setRangeError(null); onChange(value.filter((_, i) => i !== index)); }}>Remove</Button>
      </div>)}
      <div className="flex items-center justify-between gap-3">
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...value, { categoryName: '', weight: 0, description: '' }])}>Add skill</Button>
        <span className="text-sm" aria-live="polite">{value.length ? `Total: ${Number(total.toFixed(2))}% / 100%` : 'Default weights'}</span>
      </div>
      {error && <p role="alert" className="text-sm text-[var(--error)]">{error}</p>}
    </div>
  </section>;
}
