import { handleSchedule } from "@vercel/schedules";
import {
  dispatchDueReminders,
  dispatchDueScheduledAnnouncements,
} from "@/lib/reminders";

export const POST = handleSchedule(async (metadata) => {
  const [remResult, annResult] = await Promise.all([
    dispatchDueReminders(),
    dispatchDueScheduledAnnouncements(),
  ]);
  console.log(
    `[AMELIA Schedule] ${metadata.name} (${metadata.executionId}) -> reminders(checked=${remResult.checked}, sent=${remResult.sent}, failed=${remResult.failed}) | announcements(checked=${annResult.checked}, sent=${annResult.sentAnnouncements}, emails=${annResult.emailsSent})`
  );
});
