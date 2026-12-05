import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import type { DateMark } from '@/hooks/usePeriodPayments';
import { spacing } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
import { shiftISODate, type DateRange } from '@/utils/dateEngine';

import { CalendarHandle } from './CalendarHandle';
import { PeriodCalendar } from './PeriodCalendar';
import { DAY_WIDTH, MIN_VISIBLE_DAYS, WeekStrip } from './WeekStrip';

interface CalendarSectionProps {
  today: string;
  range: DateRange;
  marks: ReadonlyMap<string, DateMark>;
  selectedDate: string | null;
  onSelectDate: (iso: string) => void;
  onClearSelection: () => void;
}

/**
 * The calendar lies straight on the screen background — no plate, no border.
 * One row of days unfolds into the month grid of the same anchor; the dotted
 * rule with the centred chevron stays under it in both states. The row itself
 * is sized from the window width so it fills the screen on any device.
 */
export function CalendarSection({
  today,
  range,
  marks,
  selectedDate,
  onSelectDate,
  onClearSelection,
}: CalendarSectionProps) {
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();

  // The section spans the home content width; mirror its horizontal padding.
  const availableWidth = width - spacing.lg * 2;
  // Roomier capsules from tablet width on, matching the two-column breakpoint.
  const dayGap = width >= 768 ? 16 : 14;
  const rawCount = Math.max(
    MIN_VISIBLE_DAYS,
    Math.floor((availableWidth + dayGap) / (DAY_WIDTH + dayGap)),
  );
  // An odd count keeps the anchor day exactly in the middle of the row.
  const visibleDays = rawCount % 2 === 0 ? rawCount - 1 : rawCount;

  const [isExpanded, setExpanded] = useState(false);
  // The window anchor is lifted here so the grid always opens on the month
  // the user is actually looking at.
  const [center, setCenter] = useState<string | null>(null);
  const anchor = center ?? selectedDate ?? today;

  return (
    <View style={styles.root}>
      <WeekStrip
        today={today}
        anchor={anchor}
        range={range}
        marks={marks}
        selectedDate={selectedDate}
        showDays={!isExpanded}
        visibleDays={visibleDays}
        dayGap={dayGap}
        onSelectDate={onSelectDate}
        onShift={(days) => setCenter(shiftISODate(anchor, days))}
        onReturnToToday={() => {
          setCenter(null);
          onClearSelection();
        }}
      />

      {isExpanded ? (
        <PeriodCalendar
          anchor={anchor}
          today={today}
          range={range}
          marks={marks}
          selectedDate={selectedDate}
          onSelectDate={onSelectDate}
        />
      ) : null}

      <CalendarHandle expanded={isExpanded} onToggle={() => setExpanded((open) => !open)} />
    </View>
  );
}

const createStyles = () =>
  StyleSheet.create({
    root: {
      gap: spacing.xs,
    },
  });
