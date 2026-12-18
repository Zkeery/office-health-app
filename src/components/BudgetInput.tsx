type BudgetProps = { value: number; onChange: (value: number) => void }

export function BudgetInput({ value, onChange }: BudgetProps) {
  return (
    <input
      type="number"
      inputMode="decimal"
      required
      min={20}
      max={300}
      step="0.01"
      value={value}
      onWheel={event => event.currentTarget.blur()}
      onChange={event => onChange(Number(event.currentTarget.value))}
    />
  )
}
