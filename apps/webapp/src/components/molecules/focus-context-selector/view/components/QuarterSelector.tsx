import type { ReactElement } from 'react';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { QUARTERS, type Quarter, isQuarter } from '@/lib/date/iso-week';

/**
 * Quarter selector component for quarterly navigation.
 *
 * @example
 * ```tsx
 * <QuarterSelector value={1} onChange={(quarter) => handleQuarterChange(quarter)} />
 * ```
 */
export interface QuarterSelectorProps {
  /** Currently selected quarter (1-4) */
  value: Quarter;
  /** Callback when quarter changes */
  onChange: (quarter: Quarter) => void;
}

export function QuarterSelector({ value, onChange }: QuarterSelectorProps): ReactElement {
  const handleValueChange = (quarter: string | null) => {
    if (quarter == null) {
      return;
    }
    const parsed = Number.parseInt(quarter, 10);
    if (isQuarter(parsed)) {
      onChange(parsed);
    }
  };

  return (
    <Select value={value.toString()} onValueChange={handleValueChange}>
      <SelectTrigger className="w-[100px]">
        <SelectValue placeholder="Quarter" />
      </SelectTrigger>
      <SelectContent>
        {QUARTERS.map((quarter) => (
          <SelectItem key={quarter} value={quarter.toString()}>
            Q{quarter}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
