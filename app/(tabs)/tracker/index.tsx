import { useRouter } from 'expo-router';
import { SleepCard, TimeTrackerCard } from '../../../src/components/DayTrackers';
import { Button, H1, P, Screen } from '../../../src/components/ui';
import { todayISO } from '../../../src/lib/progress';
import { useStore } from '../../../src/lib/store';
import { tasksForDay } from '../../../src/lib/tracker';
import { A } from '../../../src/lib/theme';

export default function TimeScreen() {
  const { date, tasks, alarms } = useStore();
  const router = useRouter();
  const day = tasksForDay(tasks, date, todayISO());
  const left = day.filter((t) => !t.done).length;
  return (
    <Screen>
      <H1>Tracker</H1>
      <P muted>Start a timer for study, work or a project. It keeps counting until you press Stop.</P>
      <Button
        kind="secondary" icon="checkbox-outline" tint={A.core}
        title={day.length ? `Tasks: ${left} to do, ${day.length - left} done` : 'Plan tasks for this day'}
        onPress={() => router.push('/tracker/tasks')}
      />
      <Button
        kind="secondary" icon="alarm-outline" tint={A.core}
        title={alarms.length ? `Alarms: ${alarms.filter((a) => a.enabled).length} on` : 'Set up an alarm'}
        onPress={() => router.push('/tracker/alarms')}
      />
      <Button
        kind="secondary" icon="stats-chart-outline" tint={A.core}
        title="Time report: total time, study and work"
        onPress={() => router.push('/tracker/report')}
      />
      <TimeTrackerCard date={date} />
      <SleepCard date={date} />
    </Screen>
  );
}
