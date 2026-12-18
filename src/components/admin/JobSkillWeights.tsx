import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { INTERVIEW_ROUND_LABELS } from '@/types/interview.types';
import { SKILL_ROUNDS, type SkillWeights } from '@/utils/skill-weights';

export function JobSkillWeights({ value, onChange }: { value: SkillWeights; onChange: (value: SkillWeights) => void }) {
  return <section className="space-y-4 border-t border-[var(--border)] pt-5">
    <h3 className="font-semibold">Interview skill weightage</h3>
    <p className="text-sm text-[var(--textSecondary)]">Set priorities for each round. Higher percentages give a skill more interview attention and scoring weight. For technical rounds, use the same skill names as the Skills field. Leave a round empty to use its defaults.</p>
    {SKILL_ROUNDS.map(round => <div key={round} className="space-y-3 rounded-lg border border-[var(--border)] p-4">
      <h4 className="font-medium">{INTERVIEW_ROUND_LABELS[round]}</h4>
      {value[round].map((row, index) => <div key={index} className="grid gap-2 sm:grid-cols-[1fr_8rem_auto]">
        <Input label="Skill" placeholder={round === 'L4_MANAGERIAL' ? 'e.g. Leadership' : 'e.g. Java'} value={row.categoryName}
          onChange={event => onChange({ ...value, [round]: value[round].map((item, i) => i === index ? { ...item, categoryName: event.target.value } : item) })} />
        <Input label="Weight (%)" type="number" min={1} max={100} step={1} value={Number.isNaN(row.weight) ? '' : row.weight}
          onChange={event => onChange({ ...value, [round]: value[round].map((item, i) => i === index ? { ...item, weight: event.target.valueAsNumber } : item) })} />
        <Button type="button" variant="ghost" aria-label={`Remove ${row.categoryName || 'skill'} from ${INTERVIEW_ROUND_LABELS[round]}`}
          onClick={() => onChange({ ...value, [round]: value[round].filter((_, i) => i !== index) })}>Remove</Button>
      </div>)}
      <div className="flex items-center justify-between gap-3">
        <Button type="button" variant="outline" size="sm" onClick={() => onChange({ ...value, [round]: [...value[round], { categoryName: '', weight: 0, description: '' }] })}>Add skill</Button>
        <span className="text-sm" aria-live="polite">{value[round].length ? `Total: ${value[round].reduce((sum, row) => sum + (row.weight || 0), 0)}% / 100%` : 'Default weights'}</span>
      </div>
    </div>)}
  </section>;
}
