import { handleSchedule } from "@vercel/schedules";
import { dispatchDueReminders } from "@/lib/reminders";

export const POST = handleSchedule(async (metadata) => {
  const result = await dispatchDueReminders();
  console.log(
    `[AMELIA Schedule] ${metadata.name} (${metadata.executionId}) -> checked=${result.checked}, sent=${result.sent}, failed=${result.failed}`
  );
});
